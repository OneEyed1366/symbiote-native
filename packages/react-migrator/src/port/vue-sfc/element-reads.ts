// A tuple element read twice in a callback is read once up front, as React held it for the render
import type { Binding, NodePath, Scope } from '@babel/traverse';
import type { Expression, Function as IFunction } from '@babel/types';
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
  for (const reference of binding?.referencePaths ?? []) {
    const owner = outermostOwner(reference, scope);
    if (owner !== null)
      owners.set(owner, [...(owners.get(owner) ?? []), reference]);
  }
  const pending = new Map<NodePath<IFunction>, string>();
  for (const [owner, references] of owners) {
    if (references.length < 2) continue;
    const local = scope.generateUid(binding?.identifier.name);
    pending.set(owner, local);
    for (const reference of references)
      replaceReference(reference, t.identifier(local));
  }
  scope.crawl();
  replaceRest();
  for (const [owner, local] of pending) snapshot(owner, local, at());
}
