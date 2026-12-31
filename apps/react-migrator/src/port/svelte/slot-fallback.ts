// Projects `children ?? fallback` (and left-nested chains) onto a Svelte if/else block
import type { Expression } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { INDENT, isNullish } from '../vue-sfc/template.ts';
import type { ITemplateHost } from '../vue-sfc/template.ts';

type ISlotFallbackInput = {
  expression: Expression;
  host: ITemplateHost;
  childrenReader: string | null;
  depth: number;
  render: (value: Expression, innerDepth: number) => string[];
};

function nullishFallbackOf(
  value: Expression,
  childrenName: string | null,
): Expression | null {
  if (childrenName === null) return null;
  if (
    !t.isLogicalExpression(value) ||
    (value.operator !== '??' && value.operator !== '||')
  )
    return null;
  const { left, right, operator } = value;
  if (t.isIdentifier(left, { name: childrenName })) return right;
  const previous = nullishFallbackOf(left, childrenName);
  if (previous === null) return null;
  return isNullish(previous)
    ? right
    : t.logicalExpression(operator, previous, right);
}

export function renderSvelteSlotFallback({
  expression,
  host,
  childrenReader,
  depth,
  render,
}: ISlotFallbackInput): string[] | null {
  const fallback = nullishFallbackOf(expression, host.childrenName);
  if (fallback === null) return null;
  const name = childrenReader ?? host.childrenName;
  if (name === null) return render(fallback, depth);
  const slot = host.slot();
  const pad = INDENT.repeat(depth);
  const test =
    t.isLogicalExpression(expression) && expression.operator === '||'
      ? name
      : `${name} != null`;
  return [
    `${pad}{#if ${test}}`,
    `${pad}${INDENT}${slot}`,
    `${pad}{:else}`,
    ...render(fallback, depth + 1),
    `${pad}{/if}`,
  ];
}
