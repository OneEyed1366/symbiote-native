// What a native root holds inside itself, and how an Angular class renders and provides it
import type { Expression, JSXElement, JSXFragment } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { containsJsx } from '../react-shapes.ts';
import type { IProps } from '../vue-sfc/component.ts';
import { renderProps } from '../vue-sfc/factory.ts';
import { PORT_RUNTIME } from '../vue-sfc/runtime-names.ts';
import {
  TAG_KIND,
  hasRefAttribute,
  isHostTag,
  refNameOf,
  soleChild,
  spreadsName,
  takeExplicitChildren,
} from '../vue-sfc/template.ts';
import type { ITag } from '../vue-sfc/template.ts';
import { providerValue, typeHandlers } from '../vue-tsx/component.ts';
import { ANGULAR_API } from './reactivity.ts';
import type { IAngularApi } from './reactivity.ts';
import { escapedTemplateText, staticTextOf } from './static-text.ts';

type IProvided = { context: string; value: Expression };

// A child drawn inside the view, with props of its own and, as a guarded one, a condition
type IDrawn = {
  // The names its props and its condition take in the scope `setup` returns
  key: string;
  viewName: string;
  isHost: boolean;
  // Another ported component of the package, which draws its own view
  isComponent: boolean;
  // The local holding the name of a view picked at run time, which an outlet draws
  chosen: string | null;
  element: JSXElement;
  condition: Expression | null;
  content: IContent;
  // The body's name of the function the view hands its host to
  ref: string | null;
};

// A child that is a name, holding what a render prop or a helper handed back, which an outlet draws
type IValue = { key: string; value: Expression };

const SLOT = 'slot';
type ILocal = { key: string; outlet: Expression };
type IPart = IDrawn | IValue | ILocal | typeof SLOT;

const isDrawn = (part: IPart): part is IDrawn =>
  typeof part === 'object' && 'content' in part;
const isValue = (part: IPart): part is IValue =>
  typeof part === 'object' && 'value' in part;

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
};
type IChild = JSXElement['children'][number];

const NO_RULE = 'JSX children in a native view: no rule yet';
const SHOWN = 'isShown';
const PROJECTED = '<ng-content />';
const OUTLET = '<ng-container [ngTemplateOutlet]="content ?? null" />';
export const ANGULAR_TEMPLATE_NOTE =
  'the app wraps the children in `<ng-template>`';

const providedName = (context: string): string => `provided${context}`;

function isSlot(child: IChild | null, childrenName: string | null): boolean {
  if (childrenName === null || !t.isJSXExpressionContainer(child)) return false;
  return t.isIdentifier(child.expression, { name: childrenName });
}

// `{test ? <X /> : null}` as its test and element, a plain element as itself, any other child null
function guardedElement(child: IChild) {
  if (t.isJSXElement(child)) return { condition: null, element: child };
  const held = t.isJSXExpressionContainer(child) ? child.expression : null;
  // A method that only draws is written where it was called, which leaves its markup in braces
  if (t.isJSXElement(held)) return { condition: null, element: held };
  const isGuard =
    t.isConditionalExpression(held) && t.isNullLiteral(held.alternate);
  if (!isGuard || !t.isJSXElement(held.consequent)) return null;
  return { condition: held.test, element: held.consequent };
}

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
export const chosenNameOf = (tag: ITag): string | null =>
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

function drawnChild(
  guarded: NonNullable<ReturnType<typeof guardedElement>>,
  source: IContentSource,
): IDrawn | null {
  const { element } = guarded;
  const tag = source.tagOf(element.openingElement.name);
  const viewName = viewNameOf(tag);
  if (viewName === null) return null;
  const key = `drawn${source.tally.count++}`;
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
  const content = contentOf(element, source);
  if (content.template !== null) refuse(NO_RULE);
  return {
    key,
    viewName,
    ...viewKindOf(tag, content),
    ...guarded,
    content,
    ref,
  };
}

const isValueLeaf = (expr: Expression): boolean =>
  t.isIdentifier(expr) ||
  (t.isLogicalExpression(expr, { operator: '??' }) &&
    t.isIdentifier(expr.left) &&
    t.isNullLiteral(expr.right));

// `{other}`, `{cond && other}`, or `{cond ? other : null}`: a value drawn by the outlet
function valueChild(child: IChild, source: IContentSource): IValue | null {
  if (!t.isJSXExpressionContainer(child) || !t.isExpression(child.expression))
    return null;
  const { expression } = child;
  const key = () => `drawn${source.tally.count++}`;
  if (isValueLeaf(expression)) return { key: key(), value: expression };
  if (
    t.isConditionalExpression(expression) &&
    t.isNullLiteral(expression.alternate) &&
    isValueLeaf(expression.consequent)
  ) {
    return { key: key(), value: expression };
  }
  if (
    t.isLogicalExpression(expression, { operator: '&&' }) &&
    isValueLeaf(expression.right)
  ) {
    const value = t.conditionalExpression(
      expression.left,
      expression.right,
      t.identifier('undefined'),
    );
    return { key: key(), value };
  }
  return null;
}

function partOf(child: IChild, source: IContentSource): IPart | null {
  if (isSlot(child, source.props.childrenName)) return SLOT;
  const value = valueChild(child, source);
  if (value !== null) return value;
  const guarded = guardedElement(child);
  if (!guarded) return null;
  const { element, condition } = guarded;
  const tag = source.tagOf(element.openingElement.name);
  if (tag.kind !== TAG_KIND.component || !source.isLocalTag(tag))
    return drawnChild(guarded, source);
  if (hasRefAttribute(element))
    return refuse('a ref on a local component has no query');
  const props = renderProps(element, null);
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
    t.objectProperty(t.identifier('type'), t.identifier(tag.name)),
    t.objectProperty(t.identifier('inputs'), inputs),
  ]);
  const outlet = condition
    ? t.conditionalExpression(condition, component, t.nullLiteral())
    : component;
  return { key: `drawn${source.tally.count++}`, outlet };
}

export function usesLocalComponent({ parts }: IContent): boolean {
  return parts.some(
    part =>
      part !== SLOT &&
      ('outlet' in part || (isDrawn(part) && usesLocalComponent(part.content))),
  );
}

// The children as parts, null where one of them is no element the view draws itself
function drawnParts(
  element: Pick<JSXElement, 'children'>,
  source: IContentSource,
): IPart[] | null {
  const parts: IPart[] = [];
  for (const child of element.children) {
    if (t.isJSXText(child) && child.value.trim() === '') continue;
    const part = partOf(child, source);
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
  const inner = soleChild(element);
  if (isSlot(inner, source.props.childrenName)) return [own];
  return t.isJSXElement(inner)
    ? [own, ...providedChain(inner, source)]
    : refuse(NO_RULE);
}

// A fragment draws its children and no view of its own, so they have to be elements drawn by it
export function fragmentContent(
  fragment: JSXFragment,
  source: IContentSource,
): IContent {
  const parts =
    drawnParts(fragment, source) ??
    refuse('a fragment that draws no element of its own');
  return { isProjected: false, template: null, parts };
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
    if (isSlot(child, source.props.childrenName) || containsJsx(explicit)) {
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
  const only = soleChild(element);
  if (isSlot(only, props.childrenName))
    return { isProjected: true, template: null, parts: [] };
  if (only === null) {
    if (
      element.children.some(
        each => !t.isJSXText(each) || each.value.trim() !== '',
      )
    )
      refuse(NO_RULE);
    const isProjected =
      props.childrenName === null && spreadsName(element, props.restName);
    return { isProjected, template: null, parts: [], isFromRest: isProjected };
  }
  const guarded = guardedElement(only) ?? refuse(NO_RULE);
  const provided = providedChain(guarded.element, source);
  const contexts = new Set(provided.map(each => each.context));
  if (contexts.size < provided.length) refuse('one context provided twice');
  return {
    isProjected: false,
    template: { condition: guarded.condition, provided },
    parts: [],
  };
}

// Where the class puts `<ng-content />`: Angular projects into one place only
export function projectionsIn({ isProjected, parts }: IContent): number {
  const drawn = parts.map(each =>
    isDrawn(each) ? projectionsIn(each.content) : Number(each === SLOT),
  );
  return Number(isProjected) + drawn.reduce((sum, each) => sum + each, 0);
}

// Whether a host primitive such as `<view>` is written inside, which the class has to import
export function usesHostElements({ parts }: IContent): boolean {
  return parts.some(
    each => isDrawn(each) && (each.isHost || usesHostElements(each.content)),
  );
}

// Whether a name is drawn by an outlet below, which the class imports and its setup feeds
export const usesValues = ({ parts }: IContent): boolean =>
  parts.some(
    each => isValue(each) || (isDrawn(each) && usesValues(each.content)),
  );

// Whether a view below is written with the directive that sets its props
export const usesHostProps = (content: IContent): boolean =>
  drawnIn(content, part =>
    part.isComponent || part.chosen !== null ? [] : [part.key],
  ).length > 0;

// Whether a view below is drawn by the outlet of a view picked at run time
export const usesChosen = (content: IContent): boolean =>
  drawnIn(content, part => (part.chosen === null ? [] : [part.key])).length > 0;

type IView = Pick<
  IDrawn,
  'viewName' | 'isHost' | 'isComponent' | 'chosen' | 'ref' | 'element'
>;

// What the component draws: a component that draws nothing has none, a fragment has no view
export type IRoot = { view: IView | null; content: IContent };

// The name of the root view's props bag in what `setup` returns
export const NATIVE_PROPS = 'nativeProps';
// The key of the root view's own ref, as a drawn view has its own
export const ROOT_KEY = 'root';

// The props bag of a view, or for one picked at run time the descriptor its outlet draws
function viewValue(view: IView, refName: string | null): Expression {
  const bag = t.objectExpression(
    renderProps(view.element, view.ref ?? refName),
  );
  if (view.chosen === null) return bag;
  const own = (name: string, value: Expression) =>
    t.objectProperty(t.identifier(name), value);
  const type = own('type', t.identifier(view.chosen));
  return t.objectExpression([
    type,
    own('props', bag),
    own('children', t.arrayExpression([])),
  ]);
}

// What `setup` computes for the template: the root view's props bag, then what the content needs
export function rootValues(
  { view, content }: IRoot,
  refName: string | null,
): (readonly [string, Expression])[] {
  if (view === null) return contentValues(content, refName);
  const bag = [NATIVE_PROPS, viewValue(view, refName)] as const;
  const ref =
    view.ref === null
      ? []
      : [[`${ROOT_KEY}Ref`, t.identifier(view.ref)] as const];
  return [bag, ...ref, ...contentValues(content, refName)];
}

// What `setup` computes for the template and the providers, under the names they read
function contentValues(
  content: IContent,
  refName: string | null,
): (readonly [string, Expression])[] {
  const drawn = content.parts.flatMap(part => {
    if (isValue(part)) {
      const shown = t.callExpression(t.identifier(PORT_RUNTIME.shownValue), [
        part.value,
      ]);
      return [[`${part.key}Value`, shown] as const];
    }
    if (part !== SLOT && 'outlet' in part)
      return [[`${part.key}Outlet`, part.outlet] as const];
    if (!isDrawn(part)) return [];
    const props = [`${part.key}Props`, viewValue(part, refName)] as const;
    const shown =
      part.condition === null
        ? []
        : [[`${part.key}Shown`, part.condition] as const];
    const ref =
      part.ref === null
        ? []
        : [[`${part.key}Ref`, t.identifier(part.ref)] as const];
    return [props, ...shown, ...ref, ...contentValues(part.content, refName)];
  });
  const { template } = content;
  if (template === null) return drawn;
  const own =
    template.condition === null ? [] : [[SHOWN, template.condition] as const];
  return [
    ...own,
    ...template.provided.map(
      each => [providedName(each.context), each.value] as const,
    ),
    ...drawn,
  ];
}

// A ported component takes the props bag as its own input, an outlet the descriptor it draws, and
// any other element the bag through the directive
export function propsBinding(
  { isComponent, chosen }: Pick<IView, 'isComponent' | 'chosen'>,
  bag: string,
): string {
  if (chosen !== null) return `[node]="${bag}"`;
  const input = isComponent ? 'forwardedProps' : 'symbioteHostProps';
  return `[${input}]="${bag}"`;
}

// Left out while the value draws nothing, as the outlet keeps what it drew last
function valueMarkup(key: string): string {
  const element = `<${CHOSEN_OUTLET} [node]="shown.node" />`;
  const template = '<ng-container [ngTemplateOutlet]="shown.template" />';
  const branches = `@if (shown.node) { ${element} } @else if (shown.template) { ${template} } @else { {{ shown.text }} }`;
  return `@for (shown of scope.${key}Value(); track shown.key) { ${branches} }`;
}

function partMarkup(part: IPart): string {
  if (part === SLOT) return PROJECTED;
  if (isValue(part)) return valueMarkup(part.key);
  if ('outlet' in part) {
    const outlet =
      '<ng-container [ngComponentOutlet]="local.type" [ngComponentOutletInputs]="local.inputs" />';
    return `@if (scope.${part.key}Outlet(); as local) { ${outlet} }`;
  }
  const reference = part.ref === null ? '' : `#${part.key} `;
  const bag = `scope.${part.key}Props()`;
  const opening = part.element.openingElement;
  const bindings = opening.name.extra?.requiresReader
    ? opening.attributes
        .map(attr => {
          if (!t.isJSXAttribute(attr) || !t.isJSXIdentifier(attr.name))
            return refuse('static child needs named inputs');
          const key = attr.name.name;
          return `[${key}]="${bag}.${key}"`;
        })
        .join(' ')
    : propsBinding(part, bag);
  const props = `${reference}${bindings}`;
  const element = `<${part.viewName} ${props}>${contentMarkup(part.content)}</${part.viewName}>`;
  return part.condition === null
    ? element
    : `@if (scope.${part.key}Shown()) { ${element} }`;
}

export function contentMarkup({
  isProjected,
  template,
  parts,
  text,
}: IContent): string {
  if (text !== undefined) return escapedTemplateText(text);
  if (parts.length > 0) return parts.map(partMarkup).join('');
  if (template === null) return isProjected ? PROJECTED : '';
  return template.condition === null
    ? OUTLET
    : `@if (scope.${SHOWN}()) { ${OUTLET} }`;
}

const REST_NOTE =
  'children in the rest props are not drawn by a view chosen at run time';

// What the ledger says about the children of the root and of the views below it
export function contentNotes({ content }: IRoot): string[] {
  const contents = [content, ...drawnIn(content, part => [part.content])];
  const hasDroppedRest = contents.some(
    each => each.isFromRest === true && !each.isProjected,
  );
  const template = content.template === null ? [] : [ANGULAR_TEMPLATE_NOTE];
  return hasDroppedRest ? [...template, REST_NOTE] : template;
}

// `scope` is read inside `computed`: it exists only once the class has run `setup`
function providerLine(owner: string, context: string): string {
  const value = `self.scope.${providedName(context)}()`;
  const body = `const self = inject(forwardRef(() => ${owner})); return computed(() => ${value});`;
  return `    ${context}.provide(() => { ${body} }),`;
}

// What `pick` takes from each view drawn below, every one before the views it holds
const drawnIn = <T>({ parts }: IContent, pick: (part: IDrawn) => T[]): T[] =>
  parts.flatMap(each =>
    isDrawn(each) ? [...pick(each), ...drawnIn(each.content, pick)] : [],
  );

type IRefHolder = Pick<IDrawn, 'key' | 'viewName' | 'isComponent' | 'chosen'>;

// The views that hand what they are to a function or a box, which the class reads by query
const refsIn = ({ view, content }: IRoot): IRefHolder[] => {
  const own = view?.ref ? [{ ...view, key: ROOT_KEY }] : [];
  return [
    ...own,
    ...drawnIn(content, part => (part.ref === null ? [] : [part])),
  ];
};

// The classes of the ported components a template draws, which its class has to import
const componentsIn = (content: IContent): string[] =>
  drawnIn(content, part => (part.isComponent ? [part.viewName] : []));

function hostRefField(key: string): string {
  return `  private readonly ${key}Attach = this.hostRef(node => this.handOver(this.scope.${key}Ref(), node));`;
}

// The outlet of a chosen view swaps its node when the choice changes, which no query setter sees,
// so the class looks at the outlet after every check
function chosenRefLines({ key }: IRefHolder): string[] {
  return [
    hostRefField(key),
    `  @ViewChild('${key}') ${key}Outlet?: DescriptorOutlet;`,
    `  ${key}Sync(): void {`,
    `    this.${key}Attach(hostInstance(this.${key}Outlet?.rootNode) ?? null);`,
    '  }',
  ];
}

// A query setter: the ref gets each node that appears and never a missing one. A ported component
// hands out its own instance, a host tag the native node it drew
function refLines(holder: IRefHolder): string[] {
  if (holder.chosen !== null) return chosenRefLines(holder);
  const { key, isComponent, viewName } = holder;
  if (!isComponent)
    return [
      hostRefField(key),
      `  @ViewChild('${key}', { read: ElementRef }) set ${key}(ref: ElementRef<unknown> | undefined) {`,
      `    this.${key}Attach(hostInstance(ref?.nativeElement) ?? null);`,
      '  }',
    ];
  return [
    `  private ${key}Node: unknown = null;`,
    `  @ViewChild('${key}') set ${key}(ref: ${viewName} | undefined) {`,
    `    const node = ref ?? null;`,
    `    if (node === this.${key}Node) return;`,
    `    this.${key}Node = node;`,
    `    if (node !== null) this.handOver(this.scope.${key}Ref(), node);`,
    '  }',
  ];
}

// The lines a class takes for its content: in `imports`, in the decorator, and as members
export function contentClassLines(owner: string, root: IRoot) {
  const { template } = root.content;
  const holders = refsIn(root);
  // A chosen view swaps its node with the choice, so the refs are handed it again after each check
  const chosen = holders.filter(each => each.chosen !== null);
  const sync = chosen.map(({ key }) => `    this.${key}Sync();`);
  const check =
    chosen.length === 0
      ? []
      : ['  ngAfterViewChecked(): void {', ...sync, '  }'];
  const refs = [...holders.flatMap(refLines), ...check];
  const components = componentsIn(root.content);
  if (template === null)
    return { imports: components, decorator: [], members: refs };
  const lines = template.provided.map(each =>
    providerLine(owner, each.context),
  );
  return {
    imports: ['NgTemplateOutlet', ...components],
    decorator: lines.length === 0 ? [] : ['  providers: [', ...lines, '  ],'],
    members: [
      '  @ContentChild(TemplateRef) content?: TemplateRef<unknown>;',
      ...refs,
    ],
  };
}

export function contentApis(root: IRoot): IAngularApi[] {
  const { template } = root.content;
  const refs = refsIn(root);
  const hasTag = refs.some(part => !part.isComponent && part.chosen === null);
  const hasChosen = refs.some(part => part.chosen !== null);
  const tagRead = hasTag ? [ANGULAR_API.elementRef] : [];
  const hostRead =
    hasTag || hasChosen ? [...tagRead, ANGULAR_API.hostInstance] : [];
  const queries = refs.length === 0 ? [] : [ANGULAR_API.viewChild, ...hostRead];
  if (template === null) return queries;
  const injection =
    template.provided.length === 0
      ? []
      : [ANGULAR_API.inject, ANGULAR_API.forwardRef];
  return [
    ANGULAR_API.contentChild,
    ANGULAR_API.templateRef,
    ANGULAR_API.templateOutlet,
    ...injection,
    ...queries,
  ];
}
