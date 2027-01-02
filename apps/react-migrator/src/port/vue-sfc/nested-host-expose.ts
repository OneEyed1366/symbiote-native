import type { NodePath } from '@babel/traverse';
import { parseExpression } from '@babel/parser';
import type {
  BlockStatement,
  CallExpression,
  Expression,
  FunctionDeclaration,
  Identifier,
  Node,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { REACT_API } from '../react-shapes.ts';
import { hookNameOf } from './hooks.ts';
import type { IHookRules } from './hooks.ts';
export { wrapScrollFactory } from './scroll-refresh.ts';

// `h` with a string tag reads children from a function, while a component takes slots
function slotsForTag(inner: CallExpression, slots: Expression): Expression {
  const [component] = inner.arguments;
  if (!t.isExpression(component)) return slots;
  return t.conditionalExpression(
    t.binaryExpression(
      '===',
      t.unaryExpression('typeof', t.cloneNode(component)),
      t.stringLiteral('string'),
    ),
    t.optionalCallExpression(
      t.memberExpression(t.cloneNode(slots), t.identifier('default')),
      [],
      true,
    ),
    slots,
  );
}

// Exposes a stable Proxy over the inner host ref as `$el` for the caller's template ref
export function exposeWrappedHost(
  fn: NodePath<FunctionDeclaration>,
  body: NodePath<BlockStatement>,
  context: Identifier,
  inner: CallExpression,
) {
  const [component, props, slots] = inner.arguments;
  if (!t.isIdentifier(component) || !t.isObjectExpression(props)) return;
  const [param] = fn.node.params;
  if (!t.isIdentifier(param, { name: component.name })) return;
  if (!t.isExpression(slots)) return;
  fn.node.extra = { ...fn.node.extra, forwardsHost: true };
  const held = body.scope.generateUidIdentifier('wrappedHost');
  held.typeAnnotation = t.tsTypeAnnotation(t.tsUnknownKeyword());
  const set = parseExpression(`(node: unknown) => { ${held.name} = node; }`, {
    plugins: ['typescript'],
  });
  props.properties.push(t.objectProperty(t.identifier('ref'), set));
  const expose = parseExpression(
    `${context.name}.expose({ get $el() { return ${held.name}; } })`,
  );
  body.unshiftContainer('body', [
    t.variableDeclaration('let', [t.variableDeclarator(held, t.nullLiteral())]),
    t.expressionStatement(expose),
  ]);
  inner.arguments[2] = slotsForTag(inner, slots);
}

function handleReturnsRefCurrent(factory: NodePath, localRef: string): boolean {
  if (!factory.isArrowFunctionExpression() && !factory.isFunctionExpression())
    return false;
  const { node } = factory;
  let refs = 0;
  let valid = true;
  const check = (arg: Node | null | undefined) => {
    if (
      t.isMemberExpression(arg, { computed: false }) &&
      t.isIdentifier(arg.object, { name: localRef }) &&
      t.isIdentifier(arg.property, { name: 'current' })
    )
      refs += 1;
    else if (
      !t.isNullLiteral(arg) &&
      !t.isIdentifier(arg, { name: 'undefined' })
    )
      valid = false;
  };
  if (t.isExpression(node.body)) {
    check(node.body);
    return valid && refs > 0;
  }
  factory.traverse({
    ReturnStatement(path) {
      if (path.getFunctionParent()?.node !== node) return;
      check(path.node.argument);
    },
  });
  return valid && refs > 0;
}

// Local child ref and `useImperativeHandle` returning that ref's `.current` reach the wrapped host
export function exposesLocalHost(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
  localRef: string | null,
  detectorRef: string | null,
): boolean {
  if (localRef === null || localRef === detectorRef) return false;
  for (const step of body.get('body')) {
    if (!step.isExpressionStatement()) continue;
    const call = step.get('expression');
    if (!call.isCallExpression()) continue;
    if (hookNameOf(call.node, rules) !== REACT_API.useImperativeHandle)
      continue;
    const factory = call.get('arguments')[1];
    if (!factory || factory.isSpreadElement()) return false;
    return handleReturnsRefCurrent(factory, localRef);
  }
  return false;
}

// `takeImperativeHandle` already exposed that ref's `.current`, so only `forwardsHost` is added
export function exposeLocalHostWrapper(
  fn: NodePath<FunctionDeclaration>,
  inner: CallExpression,
): void {
  fn.node.extra = { ...fn.node.extra, forwardsHost: true };
  const slots = inner.arguments[2];
  if (t.isExpression(slots)) inner.arguments[2] = slotsForTag(inner, slots);
}
