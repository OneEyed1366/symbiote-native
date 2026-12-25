// A tuple element read twice in a callback is read once up front, as React held it for the render
import type { Binding, NodePath, Scope } from '@babel/traverse';
import type {
  ConditionalExpression,
  Expression,
  Function as IFunction,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { blockBody } from './block-body.ts';

// A shorthand `{ x }` becomes `{ x: value }`, any other reference is replaced as it stands
export function replaceReference(reference: NodePath, value: Expression): void {
  const parent = reference.parentPath;
  if (
    parent?.isObjectProperty() &&
    parent.node.shorthand &&
    parent.node.value === reference.node
  ) {
    parent.node.shorthand = false;
    parent.node.value = value;
    return;
  }
  reference.replaceWith(value);
}

// The function right under the component that holds a reference, null for the component's own
function outermostOwner(
  reference: NodePath,
  scope: Scope,
): NodePath<IFunction> | null {
  let owner = reference.getFunctionParent();
  while (owner !== null && owner.scope !== scope) {
    const outer = owner.getFunctionParent();
    if (outer === null || outer.scope === scope) return owner;
    owner = outer;
  }
  return null;
}

function snapshot(
  owner: NodePath<IFunction>,
  local: string,
  value: Expression,
): void {
  const declaration = t.variableDeclaration('const', [
    t.variableDeclarator(t.identifier(local), value),
  ]);
  blockBody(owner).unshiftContainer('body', declaration);
}

// A deferred callback must call the same listener that passed the guard
export function snapshotGuardedReads(
  scope: Scope,
  name: string,
  read: () => Expression,
  rewrite: () => void,
): void {
  const binding = scope.getBinding(name);
  const isGuarded = binding?.referencePaths.some(path => {
    const parent = path.parentPath;
    const check = parent?.isUnaryExpression({ operator: '!' }) ? parent : path;
    if (check.key !== 'test') return false;
    const guard = check.parentPath;
    return guard?.isIfStatement() || guard?.isConditionalExpression();
  });
  if (isGuarded) snapshotElementReads(binding, scope, read, rewrite);
  else rewrite();
}

function renameGroup<T>(
  groups: Map<T, NodePath[]>,
  scope: Scope,
  baseName: string | undefined,
  shouldRename: (key: T, references: NodePath[]) => boolean,
): Map<T, string> {
  const pending = new Map<T, string>();
  for (const [key, references] of groups) {
    if (!shouldRename(key, references)) continue;
    const local = scope.generateUid(baseName);
    pending.set(key, local);
    for (const reference of references)
      replaceReference(reference, t.identifier(local));
  }
  return pending;
}

// TypeScript narrows a const local into a closure but not `holder.value[0]`, so the closure's
// reads share the one the outermost function takes
// `replaceRest` rewrites the other reads first, so a snapshot's own read of the name stays as it is
export function snapshotElementReads(
  binding: Binding | undefined,
  scope: Scope,
  at: () => Expression,
  replaceRest: () => void,
): void {
  const owners = new Map<NodePath<IFunction>, NodePath[]>();
  const conditionals = new Map<NodePath<ConditionalExpression>, NodePath[]>();
  for (const reference of binding?.referencePaths ?? []) {
    if (reference.isJSXIdentifier()) continue;
    const owner = outermostOwner(reference, scope);
    if (owner !== null) {
      owners.set(owner, [...(owners.get(owner) ?? []), reference]);
      continue;
    }
    const conditional = reference.findParent(
      parent => parent.isConditionalExpression() || parent.isFunction(),
    );
    if (!conditional?.isConditionalExpression()) continue;
    const refs = conditionals.get(conditional) ?? [];
    refs.push(reference);
    conditionals.set(conditional, refs);
  }
  const baseName = binding?.identifier.name;
  const pending = renameGroup(
    owners,
    scope,
    baseName,
    (_, refs) => refs.length >= 2,
  );
  const pendingConditionals = renameGroup(
    conditionals,
    scope,
    baseName,
    (conditional, refs) =>
      refs.length >= 2 && refs.some(ref => ref.node === conditional.node.test),
  );
  scope.crawl();
  replaceRest();
  for (const [owner, local] of pending) snapshot(owner, local, at());
  for (const [conditional, local] of pendingConditionals) {
    conditional.replaceWith(
      t.callExpression(
        t.arrowFunctionExpression([t.identifier(local)], conditional.node),
        [at()],
      ),
    );
  }
}
