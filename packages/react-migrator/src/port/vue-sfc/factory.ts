// A function that returns a component (a HOC) as one returning a Vue render-function component
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  FunctionDeclaration,
  JSXElement,
  ObjectMember,
  SpreadElement,
  TSTypeAnnotation,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { shorthandProperty } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { unwrapComponent } from '../react-shapes.ts';
import {
  VUE_REF_NOTE,
  blockBody,
  noInheritAttrs,
  soleReturn,
} from './component.ts';
import { VUE_API, rewriteComponentHooks } from './hooks.ts';
import type { IHookRules } from './hooks.ts';
import { attributeValue, hasRefAttribute, spreadsName } from './template.ts';

const ATTRS = 'attrs';
const SLOTS = 'slots';
const REF_ATTRIBUTE = 'ref';
const INTRINSIC_TAG = /^[a-z]/;

type IRenderProp = ObjectMember | SpreadElement;

export function renderProps(
  element: JSXElement,
  refName: string | null,
): IRenderProp[] {
  return element.openingElement.attributes.flatMap(
    (attribute): IRenderProp[] => {
      if (t.isJSXSpreadAttribute(attribute))
        return [t.spreadElement(attribute.argument)];
      if (!t.isJSXIdentifier(attribute.name))
        return refuse('namespaced JSX attribute');
      const { name } = attribute.name;
      const value = attributeValue(attribute) ?? t.booleanLiteral(true);
      // `aria-label` and the like are no identifier, so such a prop takes a quoted key
      const key = t.isValidIdentifier(name, false)
        ? t.identifier(name)
        : t.stringLiteral(name);
      if (name !== REF_ATTRIBUTE) return [t.objectProperty(key, value)];
      const isForwarded =
        refName !== null && t.isIdentifier(value, { name: refName });
      return isForwarded ? [] : refuse('a ref other than the forwarded one');
    },
  );
}

// The component a factory returns, unwrapped from `forwardRef`/`memo`: its props name and ref
export function factoryComponent(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  select?: (argument: NodePath<Expression>) => NodePath<Expression>,
): {
  returned: NodePath<Expression>;
  inner: NonNullable<ReturnType<typeof unwrapComponent>>;
  props: ReturnType<typeof t.identifier> | undefined;
  refName: string | null;
  body: NodePath<BlockStatement>;
};
export function factoryComponent(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  select:
    ((argument: NodePath<Expression>) => NodePath<Expression>) | undefined,
  options: { allowsDestructured: true },
): {
  returned: NodePath<Expression>;
  inner: NonNullable<ReturnType<typeof unwrapComponent>>;
  props:
    | ReturnType<typeof t.identifier>
    | ReturnType<typeof t.objectPattern>
    | undefined;
  refName: string | null;
  body: NodePath<BlockStatement>;
};
export function factoryComponent(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  select?: (argument: NodePath<Expression>) => NodePath<Expression>,
  options?: { allowsDestructured?: boolean },
): {
  returned: NodePath<Expression>;
  inner: NonNullable<ReturnType<typeof unwrapComponent>>;
  props:
    | ReturnType<typeof t.identifier>
    | ReturnType<typeof t.objectPattern>
    | undefined;
  refName: string | null;
  body: NodePath<BlockStatement>;
} {
  const argument = soleReturn(fn.get('body')).get('argument');
  if (!argument.isExpression())
    return refuse('a function with JSX that returns no component: no rule');
  const returned = select?.(argument) ?? argument;
  const inner = unwrapComponent(returned, rules.react);
  if (inner === null)
    return refuse('a function with JSX that returns no component: no rule');
  const [props, ref] = inner.node.params;
  if (props === undefined || t.isIdentifier(props)) {
    const refName = t.isIdentifier(ref) ? ref.name : null;
    return { returned, inner, props, refName, body: blockBody(inner) };
  }
  if (options?.allowsDestructured === true && t.isObjectPattern(props)) {
    const refName = t.isIdentifier(ref) ? ref.name : null;
    return { returned, inner, props, refName, body: blockBody(inner) };
  }
  return refuse('factory props destructured: no rule yet');
}

export function factoryElement(
  body: NodePath<BlockStatement>,
  options?: { allowsChildren: boolean },
) {
  const innerReturn = soleReturn(body);
  const element = innerReturn.node.argument;
  if (!t.isJSXElement(element))
    return refuse('component factory renders no single element');
  const { name } = element.openingElement;
  if (!t.isJSXIdentifier(name))
    return refuse('JSX member tag in a component factory');
  if (element.children.length > 0 && !options?.allowsChildren)
    return refuse('JSX children in a component factory: no rule yet');
  return {
    innerReturn,
    element,
    tagName: name.name,
    isIntrinsic: INTRINSIC_TAG.test(name.name),
  };
}

// A Solid or Svelte factory hands the caller's ref on only inside the props it spreads
export function refuseLostRef(
  element: JSXElement,
  refName: string | null,
  propsName: string | null,
): void {
  if (
    refName === null ||
    !hasRefAttribute(element) ||
    spreadsName(element, propsName)
  )
    return;
  refuse('a ref forwarded by a factory that spreads no props');
}

// Props taken whole reach the wrapped component as `attrs`, since the factory declares no props
// The wrapped element takes the factory's slots, as React hands it the `children` inside props
export function portComponentFactory(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
): string[] {
  const { returned, props, refName, body } = factoryComponent(fn, rules);
  if (props !== undefined) body.scope.rename(props.name, ATTRS);
  const { innerReturn, element, tagName, isIntrinsic } = factoryElement(body);
  const tag = isIntrinsic ? t.stringLiteral(tagName) : t.identifier(tagName);
  const renderArgs = [
    tag,
    t.objectExpression(renderProps(element, refName)),
    t.identifier(SLOTS),
  ];
  const render = t.arrowFunctionExpression(
    [],
    t.callExpression(t.identifier(VUE_API.h), renderArgs),
  );
  innerReturn.replaceWith(t.returnStatement(render));
  rewriteComponentHooks(body, rules);
  defineFactoryComponent({ fn, returned, setupBody: body.node, rules });
  return refName === null ? [] : [VUE_REF_NOTE];
}

type IFactoryParts = {
  fn: NodePath<FunctionDeclaration>;
  returned: NodePath<Expression | null | undefined>;
  setupBody: BlockStatement;
  rules: IHookRules;
};

// The factory returns `defineComponent({ setup })` and takes and returns a Vue `Component`
function defineFactoryComponent({
  fn,
  returned,
  setupBody,
  rules,
}: IFactoryParts): void {
  const context = t.objectPattern([
    shorthandProperty(ATTRS),
    shorthandProperty(SLOTS),
  ]);
  const setup = t.objectMethod(
    'method',
    t.identifier('setup'),
    [t.identifier('_props'), context],
    setupBody,
  );
  const options = t.objectExpression([noInheritAttrs(), setup]);
  returned.replaceWith(
    t.callExpression(t.identifier(VUE_API.defineComponent), [options]),
  );
  const componentType = (): TSTypeAnnotation =>
    t.tsTypeAnnotation(t.tsTypeReference(t.identifier(VUE_API.component)));
  fn.node.typeParameters = null;
  fn.node.returnType = componentType();
  for (const param of fn.node.params) {
    if (t.isIdentifier(param)) param.typeAnnotation = componentType();
  }
  for (const api of [VUE_API.defineComponent, VUE_API.h, VUE_API.component])
    rules.vueApis.add(api);
}
