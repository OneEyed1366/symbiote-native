import type { ArrowFunctionExpression } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { namesIn } from './vue-sfc/memo-deps.ts';

export function blockDerivedConditional(getter: ArrowFunctionExpression): void {
  if (!t.isConditionalExpression(getter.body)) return;
  const names = namesIn(getter.body);
  let name = '_derivedValue';
  while (names.has(name)) name += '_';
  const value = t.identifier(name);
  getter.body = t.blockStatement([
    t.variableDeclaration('const', [t.variableDeclarator(value, getter.body)]),
    t.returnStatement(t.cloneNode(value)),
  ]);
}
