import type { NodePath } from '@babel/traverse';
import type { MemberExpression } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';
import { objectKeysArgument } from './flow-object-keys-argument.ts';

export function refineFlowWrite(
  path: NodePath<MemberExpression>,
  key: string,
): void {
  const binding = path.scope.getBinding(key);
  if (!binding?.path.isVariableDeclarator()) return;
  const loop = binding.path.parentPath.parentPath;
  if (!loop?.isForOfStatement()) return;
  const arg = objectKeysArgument(loop);
  if (!arg) return;
  const input = path.scope.getBinding(arg.name)?.path;
  if (
    !input?.isIdentifier() ||
    !t.isTSTypeAnnotation(input.node.typeAnnotation)
  )
    return;
  if (!t.isTSAnyKeyword(input.node.typeAnnotation.typeAnnotation)) return;
  path.node.object = t.tsAsExpression(path.node.object, t.tsAnyKeyword());
}
