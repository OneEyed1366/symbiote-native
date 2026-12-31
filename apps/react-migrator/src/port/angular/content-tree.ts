// Resolve JSX before printing so the template and its providers share one content tree
import type { Expression, JSXElement, JSXFragment } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { containsJsx } from '../react-shapes.ts';
import type { IProps } from '../vue-sfc/component.ts';
import { boundName } from '../vue-sfc/component-props.ts';
import { renderProps } from '../vue-sfc/factory.ts';
import {
  TAG_KIND,
  hasRefAttribute,
  isHostTag,
  refNameOf,
  spreadsName,
  takeExplicitChildren,
} from '../vue-sfc/template.ts';
import type { ITag } from '../vue-sfc/template.ts';
import { providerValue, typeHandlers } from '../vue-tsx/component.ts';
import { staticTextOf } from './static-text.ts';
import { scopedChildrenState } from './scoped-children.ts';
import {
  projectedFallback,
  projectionWithFallback,
} from './toolbar-fallback.ts';
import { partitionSlotTest } from './child-partition.ts';
import type { IAngularPartition } from './child-partition.ts';
import { partitionContentOf, partitionPartOf } from './content-partition.ts';
import { valueChild } from './content-value.ts';
import type { IValuePart } from './content-value.ts';
import { pairElementsOf, slotSelectOf } from './children-locals.ts';
import {
  NO_RULE,
  conditionalSlot,
  guardedElement,
  isIgnorableChild,
  isSlot,
  onlyChild,
} from './content-guards.ts';
import type { IChild } from './content-guards.ts';

type IProvided = { context: string; value: Expression };

// A child drawn inside the view, with props of its own and, as a guarded one, a condition
export type IDrawn = {
  // The names its props and its condition take in the scope `setup` returns
  key: string;
  viewName: string;
  isHost: boolean;
  // Another ported component of the package, which draws its own view
  isComponent: boolean;
  isDynamic: boolean;
  // The local holding the name of a view picked at run time, which an outlet draws
  chosen: string | null;
  element: JSXElement;
  condition: Expression | null;
  // Set when `condition` reads class signal queries directly instead of `scope`
  isClassTest?: true;
  // Set on the alternate branch of a conditional root paired with the preceding `@if`
  isElse?: true;
  content: IContent;
  // The body's name of the function the view hands its host to
  ref: string | null;
};

// A child that is a name, holding what a render prop or a helper handed back, which an outlet draws
type IValue = IValuePart;

export const SLOT = 'slot';
type ILocal = {
  key: string;
  outlet: Expression;
  ref?: string | null;
  isList?: boolean;
  hasListChild?: boolean;
};
export type IScopedSlot = { key: string; state: Expression };
export type ISlotSelect = { selector: string; query: string };
export type ISlotBranch = {
  key: string;
  test: Expression;
  isSetupTest?: true;
  thenParts: IPart[];
  elseParts: IPart[];
};
export type IPart =
  | IDrawn
  | IValue
  | ILocal
  | IScopedSlot
  | ISlotSelect
  | ISlotBranch
  | typeof SLOT;

export const isDrawn = (part: IPart): part is IDrawn =>
  typeof part === 'object' && 'content' in part;
export const isValue = (part: IPart): part is IValue =>
  typeof part === 'object' && 'value' in part;
export const isScopedSlot = (part: IPart): part is IScopedSlot =>
  typeof part === 'object' && 'state' in part;
export const isSlotSelect = (part: IPart): part is ISlotSelect =>
  typeof part === 'object' && 'selector' in part;
export const isSlotBranch = (part: IPart): part is ISlotBranch =>
  typeof part === 'object' && 'thenParts' in part;

export type IContent = {
  // `<ng-content />`, whose children Angular creates along with the app's view
  isProjected: boolean;
  // The app's `<ng-template>`, created late: under a condition, or below a Provider
  template: { condition: Expression | null; provided: IProvided[] } | null;
  // What the view draws itself, in order, where the children are no `<ng-template>`
  parts: IPart[];
  // The words a view holds, written in the template
  text?: string;
  // The children came in the rest of the props, not as `{children}`
  isFromRest?: boolean;
};

type IContentSource = {
  props: IProps;
  tagOf: (name: JSXElement['openingElement']['name']) => ITag;
  nativePropsOf: (local: string) => string | null;
  isLocalTag: (tag: ITag) => boolean;
  // Counts the drawn children of a whole root, so no two share a key
  tally: { count: number };
  partition?: IAngularPartition | null;
};

// The adapter's outlet, which creates an element of whatever type its descriptor names
export const CHOSEN_OUTLET = 'symbiote-descriptor-outlet';

// What a template writes as the element name: a native view's own, or the tag of a host
// primitive, of a ported component or of the outlet that draws a view picked at run time
export function viewNameOf(tag: ITag): string | null {
  if (tag.kind === TAG_KIND.native) return tag.viewName;
  if (tag.kind !== TAG_KIND.component) return null;
  return tag.isView ? CHOSEN_OUTLET : tag.name;
}

// The local holding the name of a view picked at run time, null for a view the source names
const chosenNameOf = (tag: ITag): string | null =>
  tag.kind === TAG_KIND.component && tag.isView === true ? tag.name : null;

// What a view is: a host primitive, another ported component or one picked at run time, whose
// outlet has no place for children
export function viewKindOf(tag: ITag, content: IContent) {
  const chosen = chosenNameOf(tag);
  const isEmpty =
    !content.isProjected &&
    content.template === null &&
    content.parts.length === 0 &&
    content.text === undefined;
  if (chosen !== null && !isEmpty)
    refuse('children of a view chosen at run time: no rule yet');
  // A component tag that is no host primitive is another ported component of the package
  const isComponent = tag.kind === TAG_KIND.component && !isHostTag(tag);
  const isHost =
    chosen === null && tag.kind === TAG_KIND.component && !isComponent;
  return { isHost, isComponent, chosen };
}

export const isDynamicPropTag = (tag: ITag, props: IProps): boolean =>
  tag.kind === TAG_KIND.component &&
  !isHostTag(tag) &&
  !tag.isView &&
  props.kept.some(
    prop => t.isObjectProperty(prop) && boundName(prop) === tag.name,
  );

function drawnChild(
  guarded: NonNullable<ReturnType<typeof guardedElement>>,
  source: IContentSource,
): IDrawn | null {
  const { element } = guarded;
  const tag = source.tagOf(element.openingElement.name);
  const viewName = viewNameOf(tag);
  if (viewName === null) return null;
  const ref = refNameOf(element);
  if (ref === null && hasRefAttribute(element))
    refuse('a ref on a view inside the root that is no name: no rule yet');
  if (ref !== null && ref === source.props.refName)
    refuse('the forwarded ref on a view below the root: no rule yet');
  const { name } = element.openingElement;
  const propsAlias = t.isJSXIdentifier(name)
    ? source.nativePropsOf(name.name)
    : null;
  if (propsAlias !== null) typeHandlers(element, propsAlias);
  const key = `drawn${source.tally.count++}`;
  const content = contentOf(element, source);
  if (content.template !== null && content.template.provided.length > 0)
    refuse(NO_RULE);
  const kind = viewKindOf(tag, content);
  const isDynamic =
    kind.isComponent &&
    (source.isLocalTag(tag) || isDynamicPropTag(tag, source.props));
  const rewritten =
    guarded.condition && source.partition
      ? partitionSlotTest(guarded.condition, source.partition)
      : { condition: guarded.condition, isClassTest: false };
  return {
    key,
    viewName,
    isDynamic,
    ...kind,
    ...guarded,
    condition: rewritten.condition,
    ...(rewritten.isClassTest ? { isClassTest: true } : {}),
    content,
    ref,
  };
}

// Kept apart so `partOf` stays readable: local components draw through an outlet
function localOutletPart(
  guarded: NonNullable<ReturnType<typeof guardedElement>>,
  tagName: string,
  source: IContentSource,
): IPart | null {
  const { element, condition } = guarded;
  const ref = refNameOf(element);
  if (hasRefAttribute(element) && ref === null)
    return refuse('a ref on a local component has no query');
  if (isSlot(onlyChild(element), source.props.childrenName))
    return drawnChild(guarded, source);
  const props = renderProps(element, ref);
  const children = t.react.buildChildren(element);
  if (children.length > 0) {
    const [stored] = children;
    if (children.length !== 1 || !t.isIdentifier(stored))
      return refuse(NO_RULE);
    if (stored.name === source.props.childrenName) return refuse(NO_RULE);
    props.push(t.objectProperty(t.identifier('children'), stored));
  }
  const inputs = t.objectExpression([
    t.objectProperty(t.identifier('forwardedProps'), t.objectExpression(props)),
  ]);
  const component = t.objectExpression([
    t.objectProperty(t.identifier('type'), t.identifier(tagName)),
    t.objectProperty(t.identifier('inputs'), inputs),
  ]);
  const outlet = condition
    ? t.conditionalExpression(condition, component, t.nullLiteral())
    : component;
  return { key: `drawn${source.tally.count++}`, outlet, ref };
}

const partitionHelpers = (source: IContentSource) => ({
  partition: source.partition,
  childrenName: source.props.childrenName,
  tally: source.tally,
  drawElement: (element: JSXElement) =>
    drawnChild({ condition: null, element }, source),
  drawParts: (node: { children: IChild[] }) => drawnParts(node, source),
  selectPart: (selector: string, query: string): IPart => ({ selector, query }),
  branchPart: (
    key: string,
    test: Expression,
    thenParts: IPart[],
    elseParts: IPart[],
  ): IPart => ({
    key,
    test,
    thenParts,
    elseParts,
  }),
  contentOfParts: (parts: IPart[]): IContent => ({
    isProjected: false,
    template: null,
    parts,
  }),
  refuse: () => refuse(NO_RULE),
});

// Keep outlet assembly apart from the checks on the surrounding map callback
function mappedOutlet(
  element: JSXElement,
  name: string,
): { item: Expression; hasListChild: boolean } {
  const props = renderProps(element, refNameOf(element));
  const children = t.react.buildChildren(element);
  if (
    children.length > 1 ||
    (children.length === 1 && !t.isExpression(children[0]))
  )
    return refuse(NO_RULE);
  const childValue = children[0];
  if (childValue && containsJsx(childValue)) return refuse(NO_RULE);
  const item = t.objectExpression([
    ...(childValue && t.isExpression(childValue)
      ? [t.objectProperty(t.identifier('children'), childValue)]
      : []),
    t.objectProperty(t.identifier('type'), t.identifier(name)),
    t.objectProperty(
      t.identifier('inputs'),
      t.objectExpression([
        t.objectProperty(
          t.identifier('forwardedProps'),
          t.objectExpression(props),
        ),
      ]),
    ),
  ]);
  return { item, hasListChild: children.length > 0 };
}

// `{list.map((item, i) => ...)}` as outlets: the item props become a plain `inputs` bag per entry
function mapOutletPart(child: IChild, source: IContentSource): ILocal | null {
  if (!t.isJSXExpressionContainer(child) || !t.isExpression(child.expression))
    return null;
  const { expression: call } = child;
  if (!t.isCallExpression(call)) return null;
  const { callee } = call;
  if (!t.isMemberExpression(callee)) return null;
  if (!t.isIdentifier(callee.property, { name: 'map' })) return null;
  const [callback] = call.arguments;
  if (!t.isArrowFunctionExpression(callback)) return refuse(NO_RULE);
  if (!t.isBlockStatement(callback.body)) return refuse(NO_RULE);
  const [itemParam] = callback.params;
  if (!t.isIdentifier(itemParam)) return refuse(NO_RULE);
  const { body } = callback.body;
  const last = body.at(-1);
  if (!t.isReturnStatement(last) || !t.isJSXElement(last.argument))
    return refuse(NO_RULE);
  const element = last.argument;
  const name = element.openingElement.name;
  if (!t.isJSXIdentifier(name)) return refuse(NO_RULE);
  const { item, hasListChild } = mappedOutlet(element, name.name);
  last.argument = item;
  const outlet = t.callExpression(
    t.memberExpression(t.cloneNode(callee.object, true), t.identifier('map')),
    [callback],
  );
  return {
    key: `drawn${source.tally.count++}`,
    outlet,
    isList: true,
    hasListChild,
  };
}

function specialPartOf(
  child: IChild,
  source: IContentSource,
  hasSlot: boolean,
): IPart | null {
  const select = slotSelectOf(child);
  if (select !== null) return select;
  if (!hasSlot) {
    const pair = pairElementsOf(child);
    if (pair !== null) {
      const thenPart = drawnChild(
        { condition: null, element: pair.consequent },
        source,
      );
      const elsePart = drawnChild(
        { condition: null, element: pair.alternate },
        source,
      );
      if (thenPart !== null && elsePart !== null)
        return {
          key: `drawn${source.tally.count++}`,
          test: pair.test,
          isSetupTest: true,
          thenParts: [thenPart],
          elseParts: [elsePart],
        };
    }
  }
  const partitionPart = partitionPartOf(child, partitionHelpers(source));
  if (partitionPart !== null) return partitionPart;
  if (t.isJSXExpressionContainer(child) && t.isExpression(child.expression)) {
    const state = scopedChildrenState(
      child.expression,
      source.props.childrenName,
    );
    if (state !== null) return { key: `drawn${source.tally.count++}`, state };
  }
  const list = mapOutletPart(child, source);
  if (list !== null) return list;
  return valueChild(child, source.props.childrenName, source.tally);
}

function partOf(
  child: IChild,
  source: IContentSource,
  hasSlot = false,
): IPart | null {
  if (isSlot(child, source.props.childrenName, source.props.restName))
    return SLOT;
  const special = specialPartOf(child, source, hasSlot);
  if (special !== null) return special;
  const guarded = guardedElement(child);
  if (!guarded) return null;
  const tag = source.tagOf(guarded.element.openingElement.name);
  if (tag.kind !== TAG_KIND.component || !source.isLocalTag(tag))
    return drawnChild(guarded, source);
  return localOutletPart(guarded, tag.name, source);
}

export function usesLocalComponent({ parts }: IContent): boolean {
  return parts.some(
    part =>
      part !== SLOT &&
      ('outlet' in part ||
        (isDrawn(part) &&
          (part.isDynamic || usesLocalComponent(part.content))) ||
        (isSlotBranch(part) &&
          (usesLocalComponent({
            isProjected: false,
            template: null,
            parts: part.thenParts,
          }) ||
            usesLocalComponent({
              isProjected: false,
              template: null,
              parts: part.elseParts,
            })))),
  );
}

// The children as parts, null where one of them is no element the view draws itself
function drawnParts(
  element: Pick<JSXElement, 'children'>,
  source: IContentSource,
): IPart[] | null {
  const parts: IPart[] = [];
  const hasSlot = element.children.some(c =>
    isSlot(c, source.props.childrenName, source.props.restName),
  );
  for (const child of element.children) {
    if (isIgnorableChild(child)) continue;
    const fallback = projectedFallback(child, source.props.childrenName);
    if (fallback) {
      const key = `drawn${source.tally.count++}`;
      const inner = partOf(t.jsxExpressionContainer(fallback), source, hasSlot);
      if (inner === SLOT || (!inner && containsJsx(fallback)))
        return refuse(NO_RULE);
      const value = inner ?? {
        key: `drawn${source.tally.count++}`,
        value: fallback,
      };
      parts.push(
        projectionWithFallback(key, { parts: [value], template: null }),
      );
      continue;
    }
    const part = partOf(child, source, hasSlot);
    if (part === null) return null;
    parts.push(part);
  }
  return parts.some(each => each !== SLOT) ? parts : null;
}

// Providers nested one in the next, down to the `{children}` they all hold
function providedChain(
  element: JSXElement,
  source: IContentSource,
): IProvided[] {
  const tag = source.tagOf(element.openingElement.name);
  if (tag.kind !== TAG_KIND.provider) return refuse(NO_RULE);
  const own = { context: tag.context, value: providerValue(element) };
  const inner = onlyChild(element);
  if (isSlot(inner, source.props.childrenName)) return [own];
  return t.isJSXElement(inner)
    ? [own, ...providedChain(inner, source)]
    : refuse(NO_RULE);
}

function guardedProviderContent(
  only: IChild,
  source: IContentSource,
): IContent | null {
  const guarded = guardedElement(only);
  if (guarded === null) return null;
  const tag = source.tagOf(guarded.element.openingElement.name);
  if (tag.kind !== TAG_KIND.provider) return null;
  const provided = providedChain(guarded.element, source);
  const contexts = new Set(provided.map(each => each.context));
  if (contexts.size < provided.length) refuse('one context provided twice');
  return {
    isProjected: false,
    template: { condition: guarded.condition, provided },
    parts: [],
  };
}

// A fragment draws its children and no view of its own, or projects the sole `{children}` slot
export function fragmentContent(
  fragment: JSXFragment,
  source: IContentSource,
): IContent {
  const parts = drawnParts(fragment, source);
  if (parts !== null) return { isProjected: false, template: null, parts };
  const only = onlyChild(fragment);
  if (isSlot(only, source.props.childrenName)) {
    return { isProjected: true, template: null, parts: [] };
  }
  if (only === null)
    return refuse('a fragment that draws no element of its own');
  return (
    guardedProviderContent(only, source) ??
    refuse('a fragment that draws no element of its own')
  );
}

// A view picked at run time has no place for the children its rest spread would hand it
export function contentOf(
  element: JSXElement,
  source: IContentSource,
): IContent {
  const tag = source.tagOf(element.openingElement.name);
  const isNative = tag.kind === TAG_KIND.native || isHostTag(tag);
  const explicit = isNative ? takeExplicitChildren(element) : null;
  if (t.isJSXFragment(explicit)) return fragmentContent(explicit, source);
  if (explicit !== null) {
    const child = t.jsxExpressionContainer(explicit);
    if (
      isSlot(child, source.props.childrenName, source.props.restName) ||
      containsJsx(explicit)
    ) {
      return ownContentOf({ ...element, children: [child] }, source);
    }
    return {
      isProjected: false,
      template: null,
      parts: [{ key: `drawn${source.tally.count++}`, value: explicit }],
    };
  }
  const content = ownContentOf(element, source);
  const isChosen = chosenNameOf(tag) !== null;
  return isChosen && content.isFromRest
    ? { ...content, isProjected: false }
    : content;
}

function ownContentOf(element: JSXElement, source: IContentSource): IContent {
  const { props } = source;
  const parts = drawnParts(element, source);
  if (parts !== null) return { isProjected: false, template: null, parts };
  const text = staticTextOf(element);
  if (text !== null)
    return { isProjected: false, template: null, parts: [], text };
  const only = onlyChild(element);
  if (isSlot(only, props.childrenName, props.restName))
    return { isProjected: true, template: null, parts: [] };
  const condition = conditionalSlot(only, props.childrenName);
  if (condition !== null) {
    return {
      isProjected: false,
      template: { condition, provided: [] },
      parts: [],
    };
  }
  if (only === null) {
    if (element.children.some(each => !isIgnorableChild(each))) refuse(NO_RULE);
    const isProjected =
      props.childrenName === null && spreadsName(element, props.restName);
    return { isProjected, template: null, parts: [], isFromRest: isProjected };
  }
  const branched = partitionContentOf(only, partitionHelpers(source));
  if (branched !== null) return branched;
  return guardedProviderContent(only, source) ?? refuse(NO_RULE);
}
