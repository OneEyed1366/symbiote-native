import type { NodePath } from '@babel/traverse';
import type { Expression, ReturnStatement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

function fallbackOf(value: Expression, name: string): Expression | null {
  if (
    !t.isLogicalExpression(value) ||
    (value.operator !== '??' && value.operator !== '||')
  )
    return null;
  const { left, right, operator } = value;
  if (t.isIdentifier(left, { name })) return right;
  const previous = fallbackOf(left, name);
  return previous === null
    ? null
    : t.logicalExpression(operator, previous, right);
}

export function lowerSlotFallbacks(
  returned: NodePath<ReturnStatement>,
  name: string,
): void {
  const children = returned.scope.getBinding(name);
  if (!children?.constant) return;
  returned.traverse({
    LogicalExpression(path) {
      const parent = path.parentPath;
      const isChild =
        parent.isJSXExpressionContainer() &&
        !parent.parentPath.isJSXAttribute();
      if (!isChild && parent.node !== returned.node) return;
      if (path.scope.getBinding(name) !== children) return;
      const fallback = fallbackOf(path.node, name);
      if (fallback === null) return;
      path.replaceWith(
        t.jsxElement(
          t.jsxOpeningElement(t.jsxIdentifier('slot'), []),
          t.jsxClosingElement(t.jsxIdentifier('slot')),
          [t.jsxExpressionContainer(fallback)],
        ),
      );
    },
  });
}
