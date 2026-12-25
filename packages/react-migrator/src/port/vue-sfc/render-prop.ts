// A value a template would print that is really the element a prop function returned
import type { NodePath } from '@babel/traverse';
import type { Expression, Node } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { containsJsx } from '../react-shapes.ts';
import { PORT_RUNTIME, VUE_API } from './runtime-names.ts';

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

function renderHelperFn(node: Node): Node | null {
  if (t.isFunction(node)) return node;
  if (!t.isVariableDeclarator(node)) return null;
  const { init } = node;
  if (t.isArrowFunctionExpression(init) || t.isFunctionExpression(init))
    return init;
  if (t.isCallExpression(init)) {
    const [arg] = init.arguments;
    if (t.isArrowFunctionExpression(arg) || t.isFunctionExpression(arg))
      return arg;
  }
  return null;
}

// A lowered local helper holds `h(...)` / `drawData(...)` calls where JSX stood
function hasMarkupCall(body: Node): boolean {
  let found = false;
  t.traverseFast(body, child => {
    if (!t.isCallExpression(child) || !t.isIdentifier(child.callee)) return;
    if (
      child.callee.name === VUE_API.h ||
      child.callee.name === PORT_RUNTIME.drawData
    )
      found = true;
  });
  return found;
}

// `{renderHelper()}` draws the VNodes or element data the local function returns, not text
export function isLocalRenderCall(
  expression: Expression,
  body: NodePath,
): boolean {
  if (!t.isCallExpression(expression) || !t.isIdentifier(expression.callee))
    return false;
  const binding = body.scope.getBinding(expression.callee.name);
  if (!binding || binding.scope.path.isProgram()) return false;
  const fn = renderHelperFn(binding.path.node);
  if (!fn || !t.isFunction(fn)) return false;
  return containsJsx(fn.body) || hasMarkupCall(fn.body);
}
