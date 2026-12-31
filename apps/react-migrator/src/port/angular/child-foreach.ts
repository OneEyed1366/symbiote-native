import type { NodePath } from '@babel/traverse';
import type { OptionalMemberExpression, Program } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

function isChildTypeRead(path: NodePath<OptionalMemberExpression>): boolean {
  const { object, property, computed, optional } = path.node;
  if (!optional || computed || !t.isIdentifier(object)) return false;
  if (!t.isIdentifier(property, { name: 'type' })) return false;
  const callback = path.getFunctionParent();
  if (!callback || !t.isArrowFunctionExpression(callback.node)) return false;
  if (!t.isIdentifier(callback.node.params[0], { name: object.name }))
    return false;
  const call = callback.parentPath;
  if (!call?.isCallExpression() || call.node.arguments[1] !== callback.node)
    return false;
  const callee = call.node.callee;
  if (!t.isMemberExpression(callee)) return false;
  if (!t.isIdentifier(callee.object, { name: 'Children' })) return false;
  return t.isIdentifier(callee.property, { name: 'forEach' });
}

export function alignAngularChildReads(program: NodePath<Program>): void {
  program.traverse({
    OptionalMemberExpression(path) {
      if (!isChildTypeRead(path)) return;
      if (path.scope.getBinding('Object') || path.scope.getBinding('Reflect'))
        return;
      const child = path.node.object;
      if (!t.isIdentifier(child)) return;
      path.replaceWith(
        t.conditionalExpression(
          t.binaryExpression('==', t.cloneNode(child), t.nullLiteral()),
          t.unaryExpression('void', t.numericLiteral(0)),
          t.callExpression(
            t.memberExpression(t.identifier('Reflect'), t.identifier('get')),
            [
              t.callExpression(t.identifier('Object'), [t.cloneNode(child)]),
              t.stringLiteral('type'),
            ],
          ),
        ),
      );
    },
  });
}
