// Unwraps zero-arg hook accessors passed into reactive hook parameters so TS keeps inference
import type { NodePath, Scope } from '@babel/traverse';
import type { CallExpression, Expression } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

export function hookCallName({ callee }: CallExpression): string | null {
  if (t.isIdentifier(callee)) return callee.name;
  return t.isMemberExpression(callee) && t.isIdentifier(callee.property)
    ? callee.property.name
    : null;
}

export function hookAccessorCallee(
  node: Expression,
  scope: Scope,
  accessors?: ReadonlySet<string>,
): Expression | null {
  if (!t.isCallExpression(node) || node.arguments.length !== 0) return null;
  if (!t.isIdentifier(node.callee)) return null;
  if (accessors?.has(node.callee.name)) return node.callee;
  const binding = scope.getBinding(node.callee.name)?.path;
  if (
    !binding?.isVariableDeclarator() ||
    !t.isCallExpression(binding.node.init)
  )
    return null;
  return hookCallName(binding.node.init) === null ? null : node.callee;
}

export function unwrapBoxedHookAccessor(
  boxed: NodePath,
  scope: Scope,
  accessors?: ReadonlySet<string>,
): void {
  if (!boxed.isCallExpression() || boxed.node.arguments.length !== 1) return;
  const [getter] = boxed.node.arguments;
  if (
    !t.isArrowFunctionExpression(getter) ||
    getter.params.length !== 0 ||
    !t.isExpression(getter.body)
  )
    return;
  const inlined = hookAccessorCallee(getter.body, scope, accessors);
  if (inlined !== null) boxed.replaceWith(inlined);
}
