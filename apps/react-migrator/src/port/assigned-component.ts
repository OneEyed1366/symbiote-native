import type { NodePath } from '@babel/traverse';
import type { Expression, FunctionDeclaration } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';

function factoryTarget(
  path: NodePath<Expression>,
  owner: NodePath<FunctionDeclaration>,
) {
  if (path.isIdentifier()) {
    const binding = path.scope.getBinding(path.node.name);
    if (!binding?.constant || !binding.path.isVariableDeclarator())
      return undefined;
    if (!t.isIdentifier(binding.path.node.id)) return undefined;
    if (binding.path.getFunctionParent()?.node !== owner.node) return undefined;
    return binding.path.get('init');
  }
  if (!path.isCallExpression() || path.scope.getBinding('Object'))
    return undefined;
  const { callee } = path.node;
  if (!t.isMemberExpression(callee, { computed: false })) return undefined;
  const isAssign =
    t.isIdentifier(callee.object, { name: 'Object' }) &&
    t.isIdentifier(callee.property, { name: 'assign' });
  return isAssign ? path.get('arguments')[0] : undefined;
}

// `Object.assign` сохраняет сам компонент вместе со статическими методами
export function assignedComponent(
  argument: NodePath<Expression>,
  owner: NodePath<FunctionDeclaration>,
): NodePath<Expression> {
  const seen = new Set<Expression>();
  let current = argument;
  while (!seen.has(current.node)) {
    seen.add(current.node);
    const next = factoryTarget(current, owner);
    if (!next?.isExpression()) return current;
    current = next;
  }
  return argument;
}
