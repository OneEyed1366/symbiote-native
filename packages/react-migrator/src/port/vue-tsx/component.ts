// One React function component as a Vue `defineComponent` whose render function keeps the JSX
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  ClassDeclaration,
  Expression,
  Function as IFunction,
  JSXAttribute,
  JSXElement,
  ObjectProperty,
  ReturnStatement,
  Statement,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import type { IReadFile } from '../../source-graph.ts';
import { shorthandProperty } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { isFunctionValue } from '../react-shapes.ts';
import {
  VUE_REF_NOTE,
  boundName,
  componentShape,
  propKey,
  provideCall,
  refuseRefBelowRoot,
  soleChild,
} from '../vue-sfc/component.ts';
import type { IProps } from '../vue-sfc/component.ts';
import { renderProps } from '../vue-sfc/factory.ts';
import { VUE_API, replaceReads, rewriteComponentHooks } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { TAG_KIND } from '../vue-sfc/template.ts';
import type { ITag } from '../vue-sfc/template.ts';

const PROPS = 'props';
const SLOTS = 'slots';
const VALUE_ATTRIBUTE = 'value';
const REF_ATTRIBUTE = 'ref';

export type ITsxComponentInput = {
  name: string;
  fn: NodePath<IFunction>;
  rules: IHookRules;
  tagOf: (name: JSXElement['openingElement']['name']) => ITag;
  // The module's name for a native local's spec props type, or null when the spec has none
  nativePropsOf: (local: string) => string | null;
  // The source file and its reader, for a target that walks the props type
  file: string;
  readFile: IReadFile;
};

// A class stands as it is, an expression is bound to the component's name
export type ITsxPort = { component: Expression | ClassDeclaration; helpers?: Statement[]; notes: string[] };
// One component's port where it stood: Vue's `defineComponent`, Solid's function, Angular's class
export type ITsxPrinter = (input: ITsxComponentInput) => ITsxPort;

type IProvide = { context: string; value: Expression };

// Setup runs once, so a prop is read off `props` where it is used, which keeps it reactive
function propAccess(property: ObjectProperty, propsName: string): Expression {
  const read = t.memberExpression(t.identifier(propsName), t.identifier(propKey(property)));
  if (!t.isAssignmentPattern(property.value)) return read;
  const isUnset = t.binaryExpression('===', read, t.identifier('undefined'));
  return t.conditionalExpression(isUnset, property.value.right, t.cloneNode(read));
}

const defaultSlot = (): Expression =>
  t.optionalCallExpression(t.memberExpression(t.identifier(SLOTS), t.identifier('default')), [], true);

// `children` is the default slot in Vue and `props.children` in Solid
export type IPropReads = { propsName: string; children: () => Expression };

export function rewritePropReads(fn: NodePath<IFunction>, props: IProps, reads: IPropReads): void {
  for (const property of props.kept) {
    if (!t.isObjectProperty(property)) continue;
    replaceReads(fn.scope, boundName(property), () => propAccess(property, reads.propsName));
  }
  if (props.childrenName !== null) replaceReads(fn.scope, props.childrenName, reads.children);
}

// `<Ctx.Provider value={x}>`: the attribute, which a target may rewrite in place
export function valueAttribute(element: JSXElement): JSXAttribute | undefined {
  return element.openingElement.attributes.find(
    (each): each is JSXAttribute => t.isJSXAttribute(each) && t.isJSXIdentifier(each.name, { name: VALUE_ATTRIBUTE }),
  );
}

export function providerValue(element: JSXElement): Expression {
  const value = valueAttribute(element)?.value;
  const expression = t.isJSXExpressionContainer(value) ? value.expression : null;
  return t.isExpression(expression) ? expression : refuse('Provider without a value');
}

export function tagNameOf(element: JSXElement): string {
  const { name } = element.openingElement;
  return t.isJSXIdentifier(name) ? name.name : '';
}

function childExpressions(children: JSXElement['children']): Expression[] {
  return children.flatMap((child): Expression[] => {
    if (t.isJSXText(child)) return child.value.trim() === '' ? [] : [t.stringLiteral(child.value.trim())];
    if (!t.isJSXExpressionContainer(child)) return t.isJSXSpreadChild(child) ? [child.expression] : [child];
    return t.isJSXEmptyExpression(child.expression) ? [] : [child.expression];
  });
}

// `Parameters<NonNullable<Props['onX']>>[0]`: the event a spec's handler prop is typed to receive
function handlerEventType(propsAlias: string, prop: string): TSType {
  const member = t.tsIndexedAccessType(
    t.tsTypeReference(t.identifier(propsAlias)),
    t.tsLiteralType(t.stringLiteral(prop)),
  );
  const handler = t.tsTypeReference(t.identifier('NonNullable'), t.tsTypeParameterInstantiation([member]));
  const params = t.tsTypeReference(t.identifier('Parameters'), t.tsTypeParameterInstantiation([handler]));
  return t.tsIndexedAccessType(params, t.tsLiteralType(t.numericLiteral(0)));
}

// Off a React tag a handler loses the contextual type React gave it, so its spec's is written in
export function typeHandlers(element: JSXElement, propsAlias: string): void {
  for (const attribute of element.openingElement.attributes) {
    if (!t.isJSXAttribute(attribute) || !t.isJSXIdentifier(attribute.name)) continue;
    const value = t.isJSXExpressionContainer(attribute.value) ? attribute.value.expression : null;
    const [param] = isFunctionValue(value) ? value.params : [];
    if (!t.isIdentifier(param) || param.typeAnnotation) continue;
    param.typeAnnotation = t.tsTypeAnnotation(handlerEventType(propsAlias, attribute.name.name));
  }
}

export function renameTag(element: JSXElement, name: string): void {
  element.openingElement.name = t.jsxIdentifier(name);
  if (element.closingElement) element.closingElement.name = t.jsxIdentifier(name);
}

// A native view is a view-name string, which JSX cannot type as a tag; `h` takes it as one
function nativeCall(path: NodePath<JSXElement>, input: ITsxComponentInput): void {
  const { node } = path;
  const local = t.identifier(tagNameOf(node));
  const propsAlias = input.nativePropsOf(local.name);
  if (propsAlias !== null) typeHandlers(node, propsAlias);
  const children = t.arrayExpression(childExpressions(node.children));
  const call = t.callExpression(t.identifier(VUE_API.h), [local, t.objectExpression(renderProps(node, null)), children]);
  input.rules.vueApis.add(VUE_API.h);
  const isJsxChild = path.parentPath.isJSXElement() || path.parentPath.isJSXFragment();
  path.replaceWith(isJsxChild ? t.jsxExpressionContainer(call) : call);
}

// A Fragment root would leave `$el` an empty anchor, so a lone element takes the Provider's place
function providerContent(element: JSXElement, isJsxChild: boolean) {
  const only = soleChild(element);
  if (t.isJSXElement(only)) return only;
  const call = t.isJSXExpressionContainer(only) && t.isCallExpression(only.expression) ? only.expression : null;
  // A native view under the Provider is already its `h` call by the time the Provider is rewritten
  if (call !== null && t.isIdentifier(call.callee, { name: VUE_API.h })) {
    return isJsxChild ? t.jsxExpressionContainer(call) : call;
  }
  return t.jsxFragment(t.jsxOpeningFragment(), t.jsxClosingFragment(), element.children);
}

// A Provider renders its children and provides in setup; an intrinsic takes its host tag
function rewriteElement(path: NodePath<JSXElement>, input: ITsxComponentInput, provides: IProvide[]) {
  const tag = input.tagOf(path.node.openingElement.name);
  if (tag.kind === TAG_KIND.native) {
    nativeCall(path, input);
    return;
  }
  if (tag.kind === TAG_KIND.provider) {
    provides.push({ context: tag.context, value: providerValue(path.node) });
    const isJsxChild = path.parentPath.isJSXElement() || path.parentPath.isJSXFragment();
    path.replaceWith(providerContent(path.node, isJsxChild));
    return;
  }
  if (tag.kind === TAG_KIND.component && tag.name !== tagNameOf(path.node)) renameTag(path.node, tag.name);
}

// A JSX framework takes no React ref: the forwarded one is dropped, any other has no rule
export function dropForwardedRef(path: NodePath<JSXAttribute>, refName: string | null): void {
  if (!t.isJSXIdentifier(path.node.name, { name: REF_ATTRIBUTE })) return;
  const { value } = path.node;
  const ref = t.isJSXExpressionContainer(value) ? value.expression : null;
  if (!t.isIdentifier(ref, { name: refName ?? undefined })) refuse('a ref other than the forwarded one');
  path.remove();
}

// Children React handed on inside the rest spread are the default slot, unless the JSX has its own
function renderRestChildren(element: JSXElement): void {
  if (element.children.length > 0) return;
  element.children = [t.jsxExpressionContainer(defaultSlot())];
  if (element.closingElement !== null && element.closingElement !== undefined) return;
  element.openingElement.selfClosing = false;
  element.closingElement = t.jsxClosingElement(t.cloneNode(element.openingElement.name));
}

// Rest props reach the root through Vue's attribute fallthrough, a parent's ref through `$el`
function rewriteJsx(returned: NodePath<ReturnStatement>, input: ITsxComponentInput, props: IProps) {
  const provides: IProvide[] = [];
  const root = returned.node.argument;
  returned.traverse({
    JSXSpreadAttribute(path) {
      if (!t.isIdentifier(path.node.argument, { name: props.restName ?? undefined })) return;
      if (path.parentPath.parentPath?.node !== root) refuse('rest props spread below the root element');
      if (props.childrenName === null && t.isJSXElement(root)) renderRestChildren(root);
      path.remove();
    },
    JSXAttribute: (path) => dropForwardedRef(path, props.refName),
    JSXElement: { exit: (path) => rewriteElement(path, input, provides) },
  });
  return provides;
}

// An identifier is a ref and is provided as one after the hooks rewrite; an expression is computed
function placeProvides(provides: IProvide[], returned: NodePath<ReturnStatement>, rules: IHookRules) {
  const identifiers = provides.filter((each) => t.isIdentifier(each.value));
  for (const { context, value } of provides.filter((each) => !t.isIdentifier(each.value))) {
    rules.vueApis.add(VUE_API.computed);
    const computed = t.callExpression(t.identifier(VUE_API.computed), [t.arrowFunctionExpression([], value)]);
    returned.insertBefore(t.expressionStatement(provideCall(context, computed)));
  }
  return identifiers;
}

function setupFunction(fn: NodePath<IFunction>, body: BlockStatement) {
  const [first] = fn.node.params;
  const props = t.identifier(PROPS);
  props.typeAnnotation = t.isObjectPattern(first) ? (first.typeAnnotation ?? null) : null;
  return t.arrowFunctionExpression([props, t.objectPattern([shorthandProperty(SLOTS)])], body);
}

export function portTsxComponent(input: ITsxComponentInput): { component: Expression; notes: string[] } {
  const { props, body, returned } = componentShape(input.fn);
  refuseRefBelowRoot(returned, props.refName, input.tagOf);
  const provides = rewriteJsx(returned, input, props);
  // The JSX rewrite replaced nodes the prop bindings point into
  input.fn.scope.crawl();
  rewritePropReads(input.fn, props, { propsName: PROPS, children: defaultSlot });
  const provideRefs = placeProvides(provides, returned, input.rules);
  const rendered = returned.node.argument ?? refuse('component returns nothing');
  const [render] = returned.replaceWith(t.returnStatement(t.arrowFunctionExpression([], rendered)));
  rewriteComponentHooks(body, input.rules);
  const refProvides = provideRefs.map(({ context, value }) => t.expressionStatement(provideCall(context, value)));
  render.insertBefore(refProvides);
  const names = t.arrayExpression(props.names.map((name) => t.stringLiteral(name)));
  const options = t.objectExpression([
    t.objectProperty(t.identifier('name'), t.stringLiteral(input.name)),
    t.objectProperty(t.identifier(PROPS), names),
  ]);
  input.rules.vueApis.add(VUE_API.defineComponent);
  const setup = setupFunction(input.fn, body.node);
  const component = t.callExpression(t.identifier(VUE_API.defineComponent), [setup, options]);
  return { component, notes: props.refName === null ? [] : [VUE_REF_NOTE] };
}
