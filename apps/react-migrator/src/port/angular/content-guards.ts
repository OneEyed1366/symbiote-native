import type { Expression, JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

export type IChild = JSXElement['children'][number];

export const NO_RULE = 'JSX children in a native view: no rule yet';

export const isIgnorableChild = (child: IChild): boolean =>
  (t.isJSXText(child) && child.value.trim() === '') ||
  (t.isJSXExpressionContainer(child) &&
    t.isJSXEmptyExpression(child.expression));

export function onlyChild(
  element: Pick<JSXElement, 'children'>,
): IChild | null {
  const [only, ...others] = element.children.filter(
    each => !isIgnorableChild(each),
  );
  return only !== undefined && others.length === 0 ? only : null;
}

export function isSlot(
  child: IChild | null,
  childrenName: string | null,
  restName: string | null = null,
): boolean {
  if (!t.isJSXExpressionContainer(child)) return false;
  if (
    childrenName !== null &&
    t.isIdentifier(child.expression, { name: childrenName })
  )
    return true;
  return (
    restName !== null &&
    t.isMemberExpression(child.expression, { computed: false }) &&
    t.isIdentifier(child.expression.object, { name: restName }) &&
    t.isIdentifier(child.expression.property, { name: 'children' })
  );
}

export function conditionalSlot(
  child: IChild | null,
  childrenName: string | null,
): Expression | null {
  if (childrenName === null || !t.isJSXExpressionContainer(child)) return null;
  const { expression } = child;
  const isSlotId = (node: Expression) =>
    t.isIdentifier(node, { name: childrenName });
  if (
    t.isLogicalExpression(expression, { operator: '&&' }) &&
    isSlotId(expression.right)
  ) {
    return expression.left;
  }
  if (!t.isConditionalExpression(expression)) return null;
  if (!t.isNullLiteral(expression.alternate)) return null;
  return isSlotId(expression.consequent) ? expression.test : null;
}

// `{test ? <X /> : null}` or `{test && <X />}` as test and element; plain element as itself
export function guardedElement(child: IChild) {
  if (t.isJSXElement(child)) return { condition: null, element: child };
  const held = t.isJSXExpressionContainer(child) ? child.expression : null;
  // A method that only draws is written where it was called, which leaves its markup in braces
  if (t.isJSXElement(held)) return { condition: null, element: held };
  if (
    t.isLogicalExpression(held, { operator: '&&' }) &&
    t.isJSXElement(held.right)
  ) {
    return { condition: held.left, element: held.right };
  }
  const isGuard =
    t.isConditionalExpression(held) && t.isNullLiteral(held.alternate);
  if (!isGuard || !t.isJSXElement(held.consequent)) return null;
  return { condition: held.test, element: held.consequent };
}
