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
import {
  handlerEventType,
  restAttributes,
  shorthandProperty,
} from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { isFunctionValue, PROPS } from '../react-shapes.ts';
import {
  VUE_REF_NOTE,
  boundName,
  componentShape,
  dropChildrenMember,
  isSpreadBelowRoot,
  noInheritAttrs,
  propKey,
  provideCall,
} from '../vue-sfc/component.ts';
import { lowerViewChoices } from '../vue-sfc/chosen-views.ts';
import { settleRefs } from '../vue-sfc/forwarded-ref.ts';
import { restChildReads, slotCall } from '../vue-sfc/slot-reads.ts';
import { soleChild } from '../vue-sfc/template.ts';
import type { IProps } from '../vue-sfc/component.ts';
import { renderProps } from '../vue-sfc/factory.ts';
import {
  VUE_API,
  replaceReads,
  rewriteComponentHooks,
} from '../vue-sfc/hooks.ts';
import {
  carryLocalRef,
  takeAttributes,
  typeHostRefs,
} from '../vue-sfc/host-refs.ts';
import type { IHandle, IHandleTarget } from '../vue-sfc/imperative-handle.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import {
  TAG_KIND,
  attributeValue,
  isRefAttribute,
  takeExplicitChildren,
} from '../vue-sfc/template.ts';
import type { ITag } from '../vue-sfc/template.ts';

const SLOTS = 'slots';
const EXPOSE = 'expose';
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
export type ITsxPort = {
  component: Expression | ClassDeclaration;
  helpers?: Statement[];
  notes: string[];
};
// One component's port where it stood: Vue's `defineComponent`, Solid's function, Angular's class
export type ITsxPrinter = (input: ITsxComponentInput) => ITsxPort;

type IProvide = { context: string; value: Expression };

// Setup runs once, so a prop is read off `props` where it is used, which keeps it reactive
function propAccess(property: ObjectProperty, propsName: string): Expression {
  const read = t.memberExpression(
    t.identifier(propsName),
    t.identifier(propKey(property)),
  );
  if (!t.isAssignmentPattern(property.value)) return read;
  const isUnset = t.binaryExpression('===', read, t.identifier('undefined'));
  return t.conditionalExpression(
    isUnset,
    property.value.right,
    t.cloneNode(read),
  );
}

const defaultSlot = (): Expression => slotCall(SLOTS);

// `children` is the default slot in Vue and `props.children` in Solid
export type IPropReads = { propsName: string; children: () => Expression };

export function rewritePropReads(
  fn: NodePath<IFunction>,
  props: IProps,
  reads: IPropReads,
): void {
  for (const property of props.kept) {
    if (!t.isObjectProperty(property)) continue;
    replaceReads(fn.scope, boundName(property), () =>
      propAccess(property, reads.propsName),
    );
  }
  if (props.childrenName !== null)
    replaceReads(fn.scope, props.childrenName, reads.children);
}

// `<Ctx.Provider value={x}>`: the attribute, which a target may rewrite in place
export function valueAttribute(element: JSXElement): JSXAttribute | undefined {
  return element.openingElement.attributes.find(
    (each): each is JSXAttribute =>
      t.isJSXAttribute(each) &&
      t.isJSXIdentifier(each.name, { name: VALUE_ATTRIBUTE }),
  );
}

export function providerValue(element: JSXElement): Expression {
  const value = valueAttribute(element)?.value;
  const expression = t.isJSXExpressionContainer(value)
    ? value.expression
    : null;
  return t.isExpression(expression)
    ? expression
    : refuse('Provider without a value');
}

export function tagNameOf(element: JSXElement): string {
  const { name } = element.openingElement;
  return t.isJSXIdentifier(name) ? name.name : '';
}

function childExpressions(children: JSXElement['children']): Expression[] {
  return children.flatMap((child): Expression[] => {
    if (t.isJSXText(child))
      return child.value.trim() === ''
        ? []
        : [t.stringLiteral(child.value.trim())];
    if (!t.isJSXExpressionContainer(child))
      return t.isJSXSpreadChild(child) ? [child.expression] : [child];
    return t.isJSXEmptyExpression(child.expression) ? [] : [child.expression];
  });
}

// Off a React tag a handler loses the contextual type React gave it, so its spec's is written in
export function typeHandlers(
  element: JSXElement,
  props: string | TSType,
): void {
  for (const attribute of element.openingElement.attributes) {
    if (!t.isJSXAttribute(attribute) || !t.isJSXIdentifier(attribute.name))
      continue;
    // A ref is no handler of the spec: its parameter is the node, typed by the tag
    if (isRefAttribute(attribute)) continue;
    const value = t.isJSXExpressionContainer(attribute.value)
      ? attribute.value.expression
      : null;
    const [param] = isFunctionValue(value) ? value.params : [];
    if (!t.isIdentifier(param) || param.typeAnnotation) continue;
    param.typeAnnotation = t.tsTypeAnnotation(
      handlerEventType(props, attribute.name.name),
    );
  }
}

export function renameTag(element: JSXElement, name: string): void {
  element.openingElement.name = t.jsxIdentifier(name);
  if (element.closingElement)
    element.closingElement.name = t.jsxIdentifier(name);
}

// A native view is a view-name string, which JSX cannot type as a tag; `h` takes it as one
function nativeCall(
  path: NodePath<JSXElement>,
  input: ITsxComponentInput,
): void {
  const { node } = path;
  const local = t.identifier(tagNameOf(node));
  const propsAlias = input.nativePropsOf(local.name);
  if (propsAlias !== null) typeHandlers(node, propsAlias);
  const children = t.arrayExpression(childExpressions(node.children));
  // A kept ref is a function by now, which `h` takes as a prop where `renderProps` takes none
  const { rest, taken } = takeAttributes(
    node,
    each => isRefAttribute(each) && isFunctionValue(attributeValue(each)),
  );
  const refs = taken.flatMap(each => {
    const value = attributeValue(each);
    return value === null
      ? []
      : [t.objectProperty(t.identifier(REF_ATTRIBUTE), value)];
  });
  const bag = t.objectExpression([...renderProps(rest, null), ...refs]);
  const call = t.callExpression(t.identifier(VUE_API.h), [
    local,
    bag,
    children,
  ]);
  input.rules.vueApis.add(VUE_API.h);
  const isJsxChild =
    path.parentPath.isJSXElement() || path.parentPath.isJSXFragment();
  path.replaceWith(isJsxChild ? t.jsxExpressionContainer(call) : call);
}

// A Fragment root would leave `$el` an empty anchor, so a lone element takes the Provider's place
function providerContent(element: JSXElement, isJsxChild: boolean) {
  const only = soleChild(element);
  if (t.isJSXElement(only)) return only;
  const call =
    t.isJSXExpressionContainer(only) && t.isCallExpression(only.expression)
      ? only.expression
      : null;
  // A native view under the Provider is already its `h` call by the time the Provider is rewritten
  if (call !== null && t.isIdentifier(call.callee, { name: VUE_API.h })) {
    return isJsxChild ? t.jsxExpressionContainer(call) : call;
  }
  return t.jsxFragment(
    t.jsxOpeningFragment(),
    t.jsxClosingFragment(),
    element.children,
  );
}

// A Provider renders its children and provides in setup; an intrinsic takes its host tag
function rewriteElement(
  path: NodePath<JSXElement>,
  input: ITsxComponentInput,
  provides: IProvide[],
) {
  const tag = input.tagOf(path.node.openingElement.name);
  if (
    tag.kind === TAG_KIND.native ||
    (tag.kind === TAG_KIND.component && tag.isView)
  ) {
    nativeCall(path, input);
    return;
  }
  if (tag.kind === TAG_KIND.provider) {
    provides.push({ context: tag.context, value: providerValue(path.node) });
    const isJsxChild =
      path.parentPath.isJSXElement() || path.parentPath.isJSXFragment();
    path.replaceWith(providerContent(path.node, isJsxChild));
    return;
  }
  if (tag.kind === TAG_KIND.component && tag.name !== tagNameOf(path.node))
    renameTag(path.node, tag.name);
}

// A JSX framework takes no React ref: the forwarded one is dropped, any other has no rule
export function dropForwardedRef(
  path: NodePath<JSXAttribute>,
  refName: string | null,
): void {
  if (!t.isJSXIdentifier(path.node.name, { name: REF_ATTRIBUTE })) return;
  const { value } = path.node;
  // A string is Vue's template ref, which stays
  if (t.isStringLiteral(value)) return;
  const ref = t.isJSXExpressionContainer(value) ? value.expression : null;
  if (!t.isIdentifier(ref, { name: refName ?? undefined }))
    refuse('a ref other than the forwarded one');
  path.remove();
}

function appendJsxChild(element: JSXElement, child: Expression): void {
  element.children.push(t.jsxExpressionContainer(child));
  if (element.closingElement !== null && element.closingElement !== undefined)
    return;
  element.openingElement.selfClosing = false;
  element.closingElement = t.jsxClosingElement(
    t.cloneNode(element.openingElement.name),
  );
}

// Rest props reach a sole root through Vue's attribute fallthrough, anywhere else they are spread
// from `attrs` under their own name. A parent's ref reaches the root through `$el`
function rewriteJsx(
  returned: NodePath<ReturnStatement>,
  input: ITsxComponentInput,
  props: IProps,
  localRefs: ReadonlySet<string>,
) {
  const root = returned.node.argument;
  const scope = returned.parentPath.node;
  const isBelow =
    t.isExpression(root) && isSpreadBelowRoot(root, props.restName, scope);
  // A class lowers its rest to `props`, the name the setup function gives its first parameter
  const spreadName =
    props.restName === PROPS
      ? returned.scope.generateUid('attrs')
      : props.restName;
  // The whole body: a helper or a local holds markup too
  const provides: IProvide[] = [];
  returned.parentPath.traverse({
    JSXElement: {
      enter({ node }) {
        const children = takeExplicitChildren(node);
        if (children !== null) appendJsxChild(node, children);
      },
      exit: path => rewriteElement(path, input, provides),
    },
    JSXSpreadAttribute(path) {
      if (
        !t.isIdentifier(path.node.argument, {
          name: props.restName ?? undefined,
        })
      )
        return;
      const element = path.parentPath.parentPath?.node;
      if (
        props.childrenName === null &&
        t.isJSXElement(element) &&
        element.children.length === 0
      ) {
        appendJsxChild(element, defaultSlot());
      }
      if (isBelow && spreadName !== null)
        path.node.argument = t.identifier(spreadName);
      else path.remove();
    },
    JSXAttribute(path) {
      const isCarried = carryLocalRef(path, localRefs, input.tagOf, {
        guard: input.rules.runtime,
      });
      if (!isCarried) dropForwardedRef(path, props.refName);
    },
  });
  return { provides, attrsName: isBelow ? spreadName : null };
}

// An identifier is a ref and is provided as one after the hooks rewrite; an expression is computed
function placeProvides(
  provides: IProvide[],
  returned: NodePath<ReturnStatement>,
  rules: IHookRules,
) {
  const identifiers = provides.filter(each => t.isIdentifier(each.value));
  for (const { context, value } of provides.filter(
    each => !t.isIdentifier(each.value),
  )) {
    rules.vueApis.add(VUE_API.computed);
    const computed = t.callExpression(t.identifier(VUE_API.computed), [
      t.arrowFunctionExpression([], value),
    ]);
    returned.insertBefore(
      t.expressionStatement(provideCall(context, computed)),
    );
  }
  return identifiers;
}

const exposeHandle: IHandleTarget['handOut'] = ({ name }) => [
  t.expressionStatement(
    t.callExpression(t.identifier(EXPOSE), [t.identifier(name)]),
  ),
];

type ISetupExtras = { handle: IHandle | null; attrsName: string | null };

function setupFunction(
  fn: NodePath<IFunction>,
  body: BlockStatement,
  extras: ISetupExtras,
) {
  const [first] = fn.node.params;
  const props = t.identifier(PROPS);
  props.typeAnnotation = t.isObjectPattern(first)
    ? (first.typeAnnotation ?? null)
    : null;
  const { handle, attrsName } = extras;
  const context = [SLOTS, ...(handle === null ? [] : [EXPOSE])].map(
    shorthandProperty,
  );
  if (attrsName !== null) {
    const attrs = fn.scope.generateUidIdentifier('attrs');
    context.push(t.objectProperty(t.identifier('attrs'), attrs));
    body.body.unshift(restAttributes(attrsName, t.cloneNode(attrs)));
  }
  return t.arrowFunctionExpression([props, t.objectPattern(context)], body);
}

// A tag picked between views has to be known as one before anything reads the refs on it; a target
// that draws a view by its name has the specs written as their names
export function withViewChoices(
  site: ITsxComponentInput,
  isNamed = false,
): ITsxComponentInput {
  const { fn, rules, tagOf } = site;
  return {
    ...site,
    tagOf: lowerViewChoices({ fn, react: rules.react, tagOf }, isNamed),
  };
}

type IDefined = { props: IProps; attrsName: string | null };

// Kept apart so the printer below reads as its steps: this only spells the `defineComponent` call
function definedComponent(
  setup: Expression,
  input: ITsxComponentInput,
  { props, attrsName }: IDefined,
) {
  const names = t.arrayExpression(
    props.names.map(each => t.stringLiteral(each)),
  );
  const options = t.objectExpression([
    t.objectProperty(t.identifier('name'), t.stringLiteral(input.name)),
    t.objectProperty(t.identifier(PROPS), names),
  ]);
  if (attrsName !== null) options.properties.push(noInheritAttrs());
  input.rules.vueApis.add(VUE_API.defineComponent);
  return t.callExpression(t.identifier(VUE_API.defineComponent), [
    setup,
    options,
  ]);
}

export function portTsxComponent(site: ITsxComponentInput): {
  component: Expression;
  notes: string[];
} {
  const input = withViewChoices(site);
  const shape = componentShape(input.fn, { declaresRestReads: true });
  const { props, body, returned } = shape;
  const refTarget = { handOut: exposeHandle, isRefRootOnly: true };
  const { handle, boxes } = settleRefs(shape, input, refTarget);
  typeHostRefs(body, returned, input);
  const { provides, attrsName } = rewriteJsx(returned, input, props, boxes);
  // The JSX rewrite replaced nodes the prop bindings point into
  input.fn.scope.crawl();
  rewritePropReads(input.fn, props, {
    propsName: PROPS,
    children: defaultSlot,
  });
  for (const read of restChildReads(input.fn, props))
    read.replaceWith(defaultSlot());
  const provideRefs = placeProvides(provides, returned, input.rules);
  const rendered =
    returned.node.argument ?? refuse('component returns nothing');
  const [render] = returned.replaceWith(
    t.returnStatement(t.arrowFunctionExpression([], rendered)),
  );
  rewriteComponentHooks(body, input.rules);
  // It holds the block itself, so the statements added below still land in it
  dropChildrenMember(input.fn);
  const setup = setupFunction(input.fn, body.node, { handle, attrsName });
  const refProvides = provideRefs.map(({ context, value }) =>
    t.expressionStatement(provideCall(context, value)),
  );
  render.insertBefore(refProvides);
  const component = definedComponent(setup, input, { props, attrsName });
  return { component, notes: props.refName === null ? [] : [VUE_REF_NOTE] };
}
