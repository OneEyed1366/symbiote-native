import type { Expression, JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

export function projectedFallback(
  child: JSXElement['children'][number],
  name: string | null,
): Expression | null {
  if (!name || !t.isJSXExpressionContainer(child)) return null;
  let head = child.expression;
  const tail: Expression[] = [];
  while (
    t.isLogicalExpression(head) &&
    (head.operator === '??' || head.operator === '||')
  ) {
    if (!t.isNullLiteral(head.right)) tail.unshift(head.right);
    head = head.left;
  }
  if (!tail.length || !t.isIdentifier(head, { name })) return null;
  return tail.reduce((left, right) => t.logicalExpression('??', left, right));
}

export function projectionWithFallback<T extends object>(
  key: string,
  content: T,
) {
  const viewName = 'ng-content';
  const name = t.jsxIdentifier(viewName);
  // `<ng-content>` accepts no host props
  name.extra = { requiresReader: true };
  const element = t.jsxElement(
    t.jsxOpeningElement(name, [], false),
    t.jsxClosingElement(t.jsxIdentifier(viewName)),
    [],
  );
  return {
    key,
    viewName,
    element,
    isHost: false,
    isComponent: false,
    isDynamic: false,
    chosen: null,
    condition: null,
    ref: null,
    content: { ...content, isProjected: true },
  };
}
