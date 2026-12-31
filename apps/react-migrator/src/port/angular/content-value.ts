// Matches `{other}`, `{cond && other}`, or `{cond ? other : null}` for Angular value outlets
import type { Expression, JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { isNullish } from '../vue-sfc/template.ts';

type IChild = JSXElement['children'][number];
export type IValuePart = { key: string; value: Expression };

export const isValueLeaf = (
  expr: Expression,
  childrenName: string | null,
): boolean => {
  if (t.isIdentifier(expr)) return expr.name !== childrenName;
  if (t.isCallExpression(expr)) return t.isIdentifier(expr.callee);
  if (!t.isLogicalExpression(expr, { operator: '??' })) return false;
  return [expr.left, expr.right].every(
    node =>
      isNullish(node) ||
      t.isStringLiteral(node) ||
      t.isNumericLiteral(node) ||
      t.isBooleanLiteral(node) ||
      isValueLeaf(node, childrenName),
  );
};

export function valueChild(
  child: IChild,
  childrenName: string | null,
  tally: { count: number },
): IValuePart | null {
  if (!t.isJSXExpressionContainer(child) || !t.isExpression(child.expression))
    return null;
  const { expression } = child;
  const key = () => `drawn${tally.count++}`;
  if (isValueLeaf(expression, childrenName))
    return { key: key(), value: expression };
  if (
    t.isConditionalExpression(expression) &&
    t.isNullLiteral(expression.alternate) &&
    isValueLeaf(expression.consequent, childrenName)
  ) {
    return { key: key(), value: expression };
  }
  if (
    t.isLogicalExpression(expression, { operator: '&&' }) &&
    isValueLeaf(expression.right, childrenName)
  ) {
    const value = t.conditionalExpression(
      expression.left,
      expression.right,
      t.identifier('undefined'),
    );
    return { key: key(), value };
  }
  return null;
}
