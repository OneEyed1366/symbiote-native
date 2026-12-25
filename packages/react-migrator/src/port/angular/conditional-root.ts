// Flattens a conditional root return (`cond ? <A /> : <B />`, early `return null`) into a fragment
import type {
  Expression,
  JSXExpressionContainer,
  JSXFragment,
  Node,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { isValueLeaf } from './content-value.ts';

function conditionalBranches(
  node: Node | null | undefined,
  ruledOut: Expression[] = [],
): JSXExpressionContainer[] | null {
  if (t.isNullLiteral(node)) return [];
  if (t.isConditionalExpression(node)) {
    const negated = t.isUnaryExpression(node.test, { operator: '!' })
      ? node.test.argument
      : t.unaryExpression('!', node.test);
    const thenParts = conditionalBranches(node.consequent, [
      ...ruledOut,
      node.test,
    ]);
    const elseParts = conditionalBranches(node.alternate, [
      ...ruledOut,
      negated,
    ]);
    if (thenParts === null || elseParts === null) return null;
    return [...thenParts, ...elseParts];
  }
  if (
    !t.isExpression(node) ||
    (!t.isJSXElement(node) &&
      !t.isJSXFragment(node) &&
      !isValueLeaf(node, null))
  ) {
    return null;
  }
  if (ruledOut.length === 0) return [t.jsxExpressionContainer(node)];
  const test = ruledOut
    .map(each => t.cloneNode(each))
    .reduce((left, right) => t.logicalExpression('&&', left, right));
  return [
    t.jsxExpressionContainer(
      t.conditionalExpression(test, node, t.nullLiteral()),
    ),
  ];
}

export function conditionalRootFragment(
  element: Node | null | undefined,
): { fragment: JSXFragment; isPair: boolean } | null {
  if (!t.isConditionalExpression(element)) return null;
  const isPair =
    t.isJSXElement(element.consequent) && t.isJSXElement(element.alternate);
  if (isPair) {
    return {
      isPair: true,
      fragment: t.jsxFragment(t.jsxOpeningFragment(), t.jsxClosingFragment(), [
        t.jsxExpressionContainer(
          t.conditionalExpression(
            element.test,
            element.consequent,
            t.nullLiteral(),
          ),
        ),
        t.jsxExpressionContainer(
          t.conditionalExpression(
            t.booleanLiteral(false),
            element.alternate,
            t.nullLiteral(),
          ),
        ),
      ]),
    };
  }
  const parts = conditionalBranches(element);
  if (parts === null) return null;
  return {
    isPair: false,
    fragment: t.jsxFragment(
      t.jsxOpeningFragment(),
      t.jsxClosingFragment(),
      parts,
    ),
  };
}
