import type { NodePath } from '@babel/traverse';
import type { Expression, MemberExpression } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';
import { refineFlowWrite } from './flow-object-write.ts';

function hasGuard(test: Expression, name: string): boolean {
  if (t.isLogicalExpression(test) && test.operator === '&&') {
    return hasGuard(test.left, name) || hasGuard(test.right, name);
  }
  return (
    t.isBinaryExpression(test, { operator: 'in' }) &&
    t.isStringLiteral(test.left) &&
    t.isIdentifier(test.right, { name })
  );
}

function isGuarded(path: NodePath<MemberExpression>, name: string): boolean {
  let child: NodePath = path;
  for (
    let parent: NodePath | null = path.parentPath;
    parent;
    child = parent, parent = parent.parentPath
  ) {
    if (parent.isFunction()) return false;
    if (!parent.isIfStatement() || child.key !== 'consequent') continue;
    if (parent.scope.getBinding(name) !== path.scope.getBinding(name)) continue;
    if (hasGuard(parent.node.test, name)) return true;
  }
  return false;
}

export function refineFlowObject(path: NodePath<MemberExpression>): void {
  const { object, property, computed } = path.node;
  if (!t.isIdentifier(object)) return;
  const binding = path.scope.getBinding(object.name);
  if (!binding?.path.isVariableDeclarator()) return;
  const declaration = binding.path.node;
  if (
    !t.isObjectExpression(declaration.init) ||
    declaration.init.properties.length !== 0
  )
    return;
  if (!t.isIdentifier(declaration.id) || declaration.id.typeAnnotation) return;
  const parent = path.parentPath;
  const write =
    parent.isAssignmentExpression() && parent.node.left === path.node;
  if (!write && !computed && isGuarded(path, object.name)) {
    path.node.object = t.tsAsExpression(object, t.tsAnyKeyword());
    return;
  }
  // Keep computed writes separate from guarded reads, which follow different Flow rules
  if (write && computed && t.isIdentifier(property))
    refineFlowWrite(path, property.name);
}
