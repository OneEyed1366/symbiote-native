// One React function component as a Vue `defineComponent` whose render function keeps the JSX
import type { NodePath } from '@babel/traverse';
import type {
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
import { babelTypes as t, type IReadFile } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import {
  dynamicNativeViewProps,
  isDynamicNativeViewTag,
} from '../native-views.ts';
import { PORT_RUNTIME } from '../vue-sfc/runtime-names.ts';
import {
  jsxAttributes,
  moveChildren,
  nativeCall,
  tagNameOf,
  typeHandlers,
} from './attributes.ts';
import { snapshotGuardedReads } from '../vue-sfc/element-reads.ts';
import { PROPS } from '../react-shapes.ts';
import {
  VUE_REF_NOTE,
  boundName,
  componentShape,
  dropChildrenMember,
  propKey,
  provideCall,
  type IProps,
} from '../vue-sfc/component.ts';
import { settleRefs } from '../vue-sfc/forwarded-ref.ts';
import { restChildReads, slotCall } from '../vue-sfc/slot-reads.ts';
import { lowerScrollRefresh } from '../vue-sfc/scroll-refresh.ts';
import {
  VUE_API,
  replaceReads,
  rewriteComponentHooks,
  type IHookRules,
} from '../vue-sfc/hooks.ts';
import { typeHostRefs } from '../vue-sfc/host-refs.ts';
import {
  TAG_KIND,
  attributeValue,
  isRefAttribute,
  listRenderer,
  soleChild,
  type ITag,
} from '../vue-sfc/template.ts';
import {
  SLOTS,
  definedComponent,
  exposeHandle,
  setupFunction,
  withViewChoices,
} from './component-setup.ts';
export { withViewChoices } from './component-setup.ts';
const VALUE_ATTRIBUTE = 'value';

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
  siblings?: Readonly<Record<string, string>>;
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
    const name = boundName(property);
    const read = () => propAccess(property, reads.propsName);
    snapshotGuardedReads(fn.scope, name, read, () =>
      replaceReads(fn.scope, name, read),
    );
    const outer = fn.scope.getBinding(name);
    fn.traverse({
      TSTypeQuery(path) {
        if (!t.isIdentifier(path.node.exprName, { name })) return;
        if (outer && path.scope.getBinding(name) !== outer) return;
        path.node.exprName = t.tsQualifiedName(
          t.identifier(reads.propsName),
          t.identifier(propKey(property)),
        );
      },
    });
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

export { tagNameOf, typeHandlers } from './attributes.ts';

export function renameTag(element: JSXElement, name: string): void {
  element.openingElement.name = t.jsxIdentifier(name);
  if (element.closingElement)
    element.closingElement.name = t.jsxIdentifier(name);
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
  const local = tagNameOf(path.node);
  if (
    isDynamicNativeViewTag(local, input.fn.scope, input.file, input.readFile)
  ) {
    const props = dynamicNativeViewProps(local, input.fn.scope);
    if (props !== null) typeHandlers(path.node, props);
    const opening = path.node.openingElement;
    opening.attributes.unshift(
      t.jsxAttribute(
        t.jsxIdentifier('view'),
        t.jsxExpressionContainer(t.identifier(local)),
      ),
    );
    for (const attr of opening.attributes) {
      if (
        t.isJSXAttribute(attr) &&
        t.isJSXIdentifier(attr.name, { name: 'ref' })
      )
        attr.name.name = 'hostRef';
    }
    renameTag(path.node, PORT_RUNTIME.nativeView);
    input.rules.runtime.add(PORT_RUNTIME.nativeView);
    return;
  }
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

export { dropForwardedRef } from './attributes.ts';

// Rest props reach a sole root through Vue's attribute fallthrough, anywhere else they are spread
// from `attrs` under their own name. A parent's ref reaches the root through `$el`
function rewriteJsx(
  returned: NodePath<ReturnStatement>,
  input: ITsxComponentInput,
  props: IProps,
  localRefs: ReadonlySet<string>,
) {
  const provides: IProvide[] = [];
  const { attrsName, visitors } = jsxAttributes(returned, props, {
    fn: input.fn,
    localRefs,
    tagOf: input.tagOf,
    runtime: input.rules.runtime,
    vueApis: input.rules.vueApis,
    defaultSlot,
  });
  // The whole body: a helper or a local holds markup too
  returned.parentPath.traverse({
    ...visitors,
    JSXElement: {
      enter: moveChildren,
      exit: path => rewriteElement(path, input, provides),
    },
  });
  const root = returned.get('argument');
  if (root.isJSXElement() && listRenderer(root)) {
    root
      .get('openingElement')
      .node.attributes.push(
        t.jsxAttribute(
          t.jsxIdentifier('v-slots'),
          t.jsxExpressionContainer(t.identifier(SLOTS)),
        ),
      );
  }
  return { provides, attrsName };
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

export function portTsxComponent(site: ITsxComponentInput): {
  component: Expression;
  notes: string[];
} {
  const input = withViewChoices(site);
  lowerScrollRefresh(input.fn, input.rules.runtime, false);
  const shape = componentShape(input.fn, { declaresRestReads: true });
  const { props, body, returned } = shape;
  const refTarget = {
    handOut: exposeHandle,
    isRefRootOnly: true,
    keepsRootRefProps: true,
  };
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
  const refProvides = provideRefs.map(({ context, value }) =>
    t.expressionStatement(provideCall(context, value)),
  );
  // Insert before `setupFunction` unshifts onto `body.node.body`, which shifts `render.key`
  render.insertBefore(refProvides);
  const setup = setupFunction(input.fn, body.node, { handle, attrsName });
  const component = definedComponent(setup, input, { props, attrsName });
  return { component, notes: props.refName === null ? [] : [VUE_REF_NOTE] };
}
