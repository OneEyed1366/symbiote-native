import type { NodePath } from '@babel/traverse';
import type { ForOfStatement } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';
import { objectKeysArgument } from './flow-object-keys-argument.ts';

export function typeFlowObjectKeys(path: NodePath<ForOfStatement>): void {
  const object = objectKeysArgument(path);
  if (!object) return;
  const source = path.node.right;
  const binding = path.scope.getBinding(object.name);
  if (!binding?.path.isVariableDeclarator() || !binding.constant) return;
  const init = binding.path.node.init;
  if (!t.isObjectExpression(init)) return;
  if (
    init.properties.some(
      property => t.isSpreadElement(property) || property.computed,
    )
  )
    return;
  const keys = t.tsTypeOperator(t.tsTypeQuery(t.cloneNode(object)), 'keyof');
  path.node.right = t.tsAsExpression(source, t.tsArrayType(keys));
}
