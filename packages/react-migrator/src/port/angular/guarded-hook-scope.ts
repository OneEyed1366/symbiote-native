import type { NodePath } from '@babel/traverse';
import type {
  FunctionDeclaration,
  Program,
  VariableDeclaration,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { signalParamName } from './prop-signals.ts';

const CONST = 'const';
function computedBody(fn: NodePath<FunctionDeclaration>) {
  const statements = fn.get('body').get('body');
  const returned = statements.find(statement => statement.isReturnStatement());
  if (!returned?.isReturnStatement()) return null;
  const call = returned.get('argument');
  if (
    !call.isCallExpression() ||
    !t.isIdentifier(call.node.callee, { name: 'computed' })
  )
    return null;
  const callback = call.get('arguments')[0];
  if (!callback?.isArrowFunctionExpression()) return null;
  const body = callback.get('body');
  if (!body.isBlockStatement()) return null;
  return { statements, returned, body };
}

function resolveSnapshot(
  item: NodePath<VariableDeclarator>,
  parts: NonNullable<ReturnType<typeof computedBody>>,
) {
  let init = item.node.init;
  const seen = new Set<string>();
  while (t.isIdentifier(init)) {
    if (seen.has(init.name)) return;
    seen.add(init.name);
    const binding = parts.body.scope.getBinding(init.name);
    if (!binding?.constant || !binding.path.isVariableDeclarator()) return;
    const parent = binding.path.parentPath;
    if (
      !parent.isVariableDeclaration({ kind: CONST }) ||
      parent.parentPath !== parts.body
    )
      return;
    init = binding.path.node.init;
  }
  if (
    t.isCallExpression(init) &&
    t.isIdentifier(init.callee) &&
    init.arguments.length === 0
  )
    return init;
}

function restoreSnapshot(
  fn: NodePath<FunctionDeclaration>,
  declaration: NodePath<VariableDeclaration>,
  parts: NonNullable<ReturnType<typeof computedBody>>,
): void {
  if (
    declaration.node.kind !== CONST ||
    declaration.node.declarations.length !== 1
  )
    return;
  const item = declaration.get('declarations')[0];
  if (!t.isIdentifier(item.node.id)) return;
  const init = resolveSnapshot(item, parts);
  if (!init || !t.isIdentifier(init.callee)) return;
  const param = fn.scope.getBinding(init.callee.name);
  if (
    !param ||
    !fn.node.params.includes(param.identifier) ||
    signalParamName(param.identifier) !== init.callee.name
  )
    return;
  const name = item.node.id.name;
  let first: NodePath | undefined;
  for (const statement of parts.statements) {
    if (statement.node === parts.returned.node) break;
    statement.traverse({
      ReferencedIdentifier(path) {
        if (!first && path.node.name === name && !path.scope.getBinding(name))
          first = statement;
      },
    });
  }
  if (!first) return;
  first.insertBefore(
    t.variableDeclaration(CONST, [
      t.variableDeclarator(t.identifier(name), t.cloneNode(init)),
    ]),
  );
  fn.scope.crawl();
  const binding = item.scope.getBinding(name);
  if (binding && !binding.referenced) declaration.remove();
}

// A hoisted registration can still refer to a snapshot inside `computed`
export function restoreGuardedHookSnapshots(program: NodePath<Program>): void {
  program.traverse({
    FunctionDeclaration(fn) {
      fn.scope.crawl();
      const parts = computedBody(fn);
      if (!parts) return;
      for (const declaration of parts.body.get('body')) {
        if (declaration.isVariableDeclaration())
          restoreSnapshot(fn, declaration, parts);
      }
    },
  });
}
