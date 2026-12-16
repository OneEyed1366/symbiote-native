// A value a template would print that is really the element a prop function returned
import type { NodePath } from '@babel/traverse';
import type { Expression } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

// The names a call may run: `f()` is `f`, `(a || b)()` is `a` and `b`
function calleeNames(callee: Expression): string[] {
  if (t.isLogicalExpression(callee))
    return [...calleeNames(callee.left), ...calleeNames(callee.right)];
  return t.isIdentifier(callee) ? [callee.name] : [];
}

function callsProp(value: Expression, props: ReadonlySet<string>): boolean {
  if (t.isCallExpression(value)) {
    return (
      t.isExpression(value.callee) &&
      calleeNames(value.callee).some(name => props.has(name))
    );
  }
  if (t.isConditionalExpression(value))
    return (
      callsProp(value.consequent, props) || callsProp(value.alternate, props)
    );
  return (
    t.isLogicalExpression(value) &&
    (callsProp(value.left, props) || callsProp(value.right, props))
  );
}

// A local that a prop's call fills counts as that call, wherever in the body it is written
export function isRenderPropValue(
  body: NodePath,
  expression: Expression,
  props: ReadonlySet<string>,
): boolean {
  if (!t.isIdentifier(expression)) return callsProp(expression, props);
  const { name } = expression;
  let isFilled = false;
  body.traverse({
    VariableDeclarator({ node }) {
      if (t.isIdentifier(node.id, { name }) && node.init)
        isFilled ||= callsProp(node.init, props);
    },
    AssignmentExpression({ node }) {
      if (t.isIdentifier(node.left, { name }))
        isFilled ||= callsProp(node.right, props);
    },
  });
  return isFilled;
}
