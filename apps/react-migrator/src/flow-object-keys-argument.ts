import type { NodePath } from '@babel/traverse';
import type { ForOfStatement, Identifier } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';

export function objectKeysArgument(
  loop: NodePath<ForOfStatement>,
): Identifier | null {
  const source = loop.node.right;
  if (
    !t.isCallExpression(source) ||
    !t.matchesPattern(source.callee, 'Object.keys')
  )
    return null;
  if (loop.scope.getBinding('Object') || source.arguments.length !== 1)
    return null;
  const argument = source.arguments[0];
  return t.isIdentifier(argument) ? argument : null;
}
