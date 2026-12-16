// JSX returned by a React component as a template, one rule per JSX form, spelled by a dialect
import type { NodePath } from '@babel/traverse';
import type {
  Expression,
  JSXAttribute,
  JSXElement,
  JSXExpressionContainer,
  JSXSpreadAttribute,
  Node,
  ObjectExpression,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode, stripExpressionTypes } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { containsJsx } from '../react-shapes.ts';
import type { IPortRuntime } from './hooks.ts';
import { isRenderPropValue } from './render-prop.ts';

export const TAG_KIND = {
  native: 'native',
  component: 'component',
  provider: 'provider',
} as const;

export type ITag =
  // `propsType` is the spec's own, named by `import()` so a file can write it with no import line
  | { kind: typeof TAG_KIND.native; viewName: string; propsType?: TSType }
  // `isView` marks a local picked between native specs, `hasHandle` one a parent's ref reaches
  | {
      kind: typeof TAG_KIND.component;
      name: string;
      isView?: true;
      isOnlyNative?: boolean;
      hasHandle?: boolean;
    }
  | { kind: typeof TAG_KIND.provider; context: string };

export type IElementTag = Exclude<ITag, { kind: typeof TAG_KIND.provider }>;

// How a template language spells what JSX means
export type ITemplateDialect = {
  // A line rendering the children held under `name`
  slot: (name: string) => string;
  conditional: (lines: string[], condition: string, depth: number) => string[];
  // The lines drawing the element `code` evaluates to, nothing while it is none
  node: (code: string, host: ITemplateHost) => string[];
  rendersExplicitChildren?: (tag: IElementTag) => boolean;
  text: (code: string) => string;
  attribute: (name: string, value: Expression, host: ITemplateHost) => string;
  // The attribute that stores the node an element drew into the ref box `name`
  hostRef: (name: string, host: ITemplateHost) => string;
  // The attribute that stores a child component's handle into the ref box `name`
  childRef?: (name: string) => string;
  // null: the target hands the rest on without writing it
  spread: (code: string, isRest: boolean) => string | null;
  // Set where the target hands the rest on to a sole root only: what writes it anywhere else
  restAttrs?: string;
  // What an element opens with, its attributes included, and the name that closes it
  element: (
    element: JSXElement,
    tag: IElementTag,
    host: ITemplateHost,
  ) => { open: string; close: string };
  wrap: (lines: string[]) => string;
};

// What the component around the JSX knows: names its props were bound to, where hoisted code goes
export type ITemplateHost = {
  dialect: ITemplateDialect;
  tagOf: (name: JSXElement['openingElement']['name']) => ITag;
  childrenName: string | null;
  restName: string | null;
  refName: string | null;
  // The dialect's `restAttrs` where a rest spread stands below the root
  writtenRest?: string;
  // Names of the `useRef` boxes the component declares for itself
  localRefs: ReadonlySet<string>;
  // Local ref box that took a merged forwarded ref, so the host tag also forwards attachments
  mergedRef?: string | null;
  // The copied helpers the component imports, for a template line that calls one
  runtime: Set<IPortRuntime>;
  // The line rendering the children, noted so the props pattern takes them
  slot: () => string;
  // The component's body and its prop names, to tell a child a prop function returned
  body: NodePath;
  propNames: ReadonlySet<string>;
  // The props typed as an element, which the template draws instead of printing
  nodeProps: ReadonlySet<string>;
  hoist: (preferredName: string, value: Expression) => string;
  provide: (context: string, value: Expression) => void;
};

export const INDENT = '  ';
const REF_PROP = 'ref';
const VALUE_PROP = 'value';
export const KEY_PROP = 'key';

export const kebab = (name: string): string =>
  name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
export const expressionCode = (expression: Expression): string =>
  printCode(stripExpressionTypes(expression));

export function isNullish(node: Node): boolean {
  return t.isNullLiteral(node) || t.isIdentifier(node, { name: 'undefined' });
}

function isNamed(node: Node, name: string | null): boolean {
  return name !== null && t.isIdentifier(node, { name });
}

export function attributeValue(attribute: JSXAttribute): Expression | null {
  const { value } = attribute;
  if (value === null || value === undefined) return t.booleanLiteral(true);
  if (t.isStringLiteral(value)) return value;
  if (t.isJSXExpressionContainer(value) && t.isExpression(value.expression))
    return value.expression;
  return refuse(`attribute value of kind ${value.type}`);
}

function renderSpread(
  attribute: JSXSpreadAttribute,
  host: ITemplateHost,
): string | null {
  const isRest = isNamed(attribute.argument, host.restName);
  if (isRest && host.writtenRest !== undefined) {
    return host.dialect.spread(host.writtenRest, false);
  }
  return host.dialect.spread(expressionCode(attribute.argument), isRest);
}

function renderAttribute(
  attribute: JSXAttribute,
  host: ITemplateHost,
  tag: ITag,
) {
  if (!t.isJSXIdentifier(attribute.name))
    return refuse('namespaced JSX attribute');
  const name = attribute.name.name;
  const value = attributeValue(attribute);
  if (value === null) return null;
  // A template attribute holds an expression, so markup inside one has nowhere to go
  t.traverseFast(value, node => {
    if (t.isJSXElement(node) || t.isJSXFragment(node))
      refuse('markup in an attribute: no rule');
  });
  if (name !== REF_PROP) return host.dialect.attribute(name, value, host);
  // A string is the template ref of a child with a handle, as Vue spells it
  if (t.isStringLiteral(value)) return `${REF_PROP}="${value.value}"`;
  // The forwarded ref is the root `$el`. A ref the component keeps takes the node a host tag drew,
  // while a ref on a component reaches an instance this port does not build
  if (isNamed(value, host.refName)) return null;
  const isLocal = t.isIdentifier(value) && host.localRefs.has(value.name);
  if (isLocal && isHostTag(tag)) return host.dialect.hostRef(value.name, host);
  const isChildHandle =
    isLocal && tag.kind === TAG_KIND.component && tag.hasHandle === true;
  if (isChildHandle && host.dialect.childRef)
    return host.dialect.childRef(value.name);
  return refuse('a ref other than the forwarded one');
}

// The one thing an element wraps, the layout whitespace around it aside
export function soleChild(
  element: Pick<JSXElement, 'children'>,
): JSXElement['children'][number] | null {
  const [only, ...others] = element.children.filter(
    each => !t.isJSXText(each) || each.value.trim() !== '',
  );
  return only !== undefined && others.length === 0 ? only : null;
}

// A lower-case tag is a host one, JSX names a component in upper case
export const isHostTag = (tag: ITag): boolean =>
  tag.kind !== TAG_KIND.component ||
  tag.isView === true ||
  /^[a-z]/.test(tag.name);

// A ref the component forwards from its own parent, as opposed to one it keeps for itself
export function hasForwardedRef(
  element: JSXElement,
  refName: string | null,
): boolean {
  return element.openingElement.attributes.some(
    each =>
      t.isJSXAttribute(each) &&
      isRefAttribute(each) &&
      t.isJSXExpressionContainer(each.value) &&
      isNamed(each.value.expression, refName),
  );
}

// Vue takes one `v-bind` without an argument per element, so two spreads and all between them
// become one object, in the written order. `ref`, `key` and markup stay for their own rules
function foldSpreads(
  { attributes }: JSXElement['openingElement'],
  host: ITemplateHost,
) {
  type IAttribute = (typeof attributes)[number];
  // A rest that falls through to the root writes nothing, so it is not one of the two
  const isFallingThrough = (each: IAttribute) =>
    t.isJSXSpreadAttribute(each) &&
    host.writtenRest === undefined &&
    isNamed(each.argument, host.restName);
  const written = attributes.filter(
    each => t.isJSXSpreadAttribute(each) && !isFallingThrough(each),
  );
  // `restAttrs` marks Vue: Svelte shares this renderer and takes any number of spreads
  if (host.dialect.restAttrs === undefined || written.length < 2)
    return attributes;
  const first = attributes.indexOf(written[0]);
  const end = attributes.indexOf(written[written.length - 1]) + 1;
  const folded = attributes
    .slice(first, end)
    .filter(each => !isFallingThrough(each));
  const apart = folded.filter(
    each =>
      t.isJSXAttribute(each) &&
      (!t.isJSXIdentifier(each.name) ||
        [REF_PROP, KEY_PROP].includes(each.name.name) ||
        containsJsx(each)),
  );
  const members = folded.flatMap((each): ObjectExpression['properties'] => {
    if (apart.includes(each)) return [];
    if (t.isJSXSpreadAttribute(each)) {
      const isRest = isNamed(each.argument, host.restName);
      return [
        t.spreadElement(
          isRest ? t.identifier(host.writtenRest ?? '') : each.argument,
        ),
      ];
    }
    const value = attributeValue(each);
    const name = t.stringLiteral(String(each.name.name));
    return value === null ? [] : [t.objectProperty(name, value)];
  });
  const bag = t.jsxSpreadAttribute(t.objectExpression(members));
  return [
    ...attributes.slice(0, first),
    ...apart,
    bag,
    ...attributes.slice(end),
  ];
}

export function renderAttributes(
  element: JSXElement,
  host: ITemplateHost,
): string {
  const tag = host.tagOf(element.openingElement.name);
  const rendered = foldSpreads(element.openingElement, host).map(attribute =>
    t.isJSXSpreadAttribute(attribute)
      ? renderSpread(attribute, host)
      : renderAttribute(attribute, host, tag),
  );
  return rendered
    .filter(each => each !== null)
    .map(each => ` ${each}`)
    .join('');
}

function withCondition(
  lines: string[],
  condition: string | null,
  host: ITemplateHost,
  depth: number,
) {
  return condition === null
    ? lines
    : host.dialect.conditional(lines, condition, depth);
}

function renderContainer(
  container: JSXExpressionContainer,
  host: ITemplateHost,
  depth: number,
) {
  const { expression } = container;
  if (t.isJSXEmptyExpression(expression)) return [];
  if (isNamed(expression, host.childrenName))
    return [`${INDENT.repeat(depth)}${host.slot()}`];
  return renderExpression(expression, host, depth, null);
}

function renderExpression(
  expression: Expression,
  host: ITemplateHost,
  depth: number,
  condition: string | null,
): string[] {
  if (
    t.isConditionalExpression(expression) &&
    isNullish(expression.alternate)
  ) {
    const test = expressionCode(expression.test);
    return renderExpression(expression.consequent, host, depth, test);
  }
  if (t.isLogicalExpression(expression, { operator: '&&' })) {
    return renderExpression(
      expression.right,
      host,
      depth,
      expressionCode(expression.left),
    );
  }
  if (isNamed(expression, host.childrenName)) {
    return withCondition(
      [`${INDENT.repeat(depth)}${host.slot()}`],
      condition,
      host,
      depth,
    );
  }
  // `x ?? null` draws what `x` draws
  if (
    t.isLogicalExpression(expression, { operator: '??' }) &&
    isNullish(expression.right)
  ) {
    return renderExpression(expression.left, host, depth, condition);
  }
  // A prop holding an element, or what a render prop returned, is drawn as the element it is
  const isNode =
    t.isIdentifier(expression) && host.nodeProps.has(expression.name);
  if (
    isNode ||
    expression.extra?.hookResult ||
    isRenderPropValue(host.body, expression, host.propNames)
  ) {
    const code = expressionCode(expression);
    const drawn = host.dialect
      .node(code, host)
      .map(line => `${INDENT.repeat(depth)}${line}`);
    return withCondition(drawn, condition, host, depth);
  }
  if (t.isJSXElement(expression)) {
    return withCondition(
      renderElement(expression, host, depth),
      condition,
      host,
      depth,
    );
  }
  if (t.isJSXFragment(expression)) {
    return withCondition(
      renderChildren(expression.children, host, depth),
      condition,
      host,
      depth,
    );
  }
  const text = [
    `${INDENT.repeat(depth)}${host.dialect.text(expressionCode(expression))}`,
  ];
  return withCondition(text, condition, host, depth);
}

function renderChildren(
  children: JSXElement['children'],
  host: ITemplateHost,
  depth: number,
) {
  return children.flatMap((child): string[] => {
    if (t.isJSXText(child)) {
      const text = child.value.replace(/\s+/g, ' ').trim();
      return text === '' ? [] : [`${INDENT.repeat(depth)}${text}`];
    }
    if (t.isJSXExpressionContainer(child))
      return renderContainer(child, host, depth);
    if (t.isJSXElement(child)) return renderElement(child, host, depth);
    if (t.isJSXFragment(child))
      return renderChildren(child.children, host, depth);
    return refuse(`JSX child of kind ${child.type}`);
  });
}

// A context Provider leaves no element: its value is provided in setup and its children stay
function renderProvider(
  element: JSXElement,
  context: string,
  host: ITemplateHost,
  depth: number,
) {
  const valueAttribute = element.openingElement.attributes.find(
    (each): each is JSXAttribute =>
      t.isJSXAttribute(each) &&
      t.isJSXIdentifier(each.name, { name: VALUE_PROP }),
  );
  const value = valueAttribute ? attributeValue(valueAttribute) : null;
  if (value === null) return refuse(`${context}.Provider without a value`);
  host.provide(context, value);
  return renderChildren(element.children, host, depth);
}

export function spreadsName(element: JSXElement, name: string | null): boolean {
  return element.openingElement.attributes.some(
    each => t.isJSXSpreadAttribute(each) && isNamed(each.argument, name),
  );
}

export const isRefAttribute = (attribute: JSXAttribute): boolean =>
  t.isJSXIdentifier(attribute.name, { name: REF_PROP });

export const hasRefAttribute = (element: JSXElement): boolean =>
  element.openingElement.attributes.some(
    each => t.isJSXAttribute(each) && isRefAttribute(each),
  );

export function refValueOf(element: JSXElement): Expression | null {
  const attribute = element.openingElement.attributes.find(
    each => t.isJSXAttribute(each) && isRefAttribute(each),
  );
  return t.isJSXAttribute(attribute) ? attributeValue(attribute) : null;
}

export function refNameOf(element: JSXElement): string | null {
  const value = refValueOf(element);
  return t.isIdentifier(value) ? value.name : null;
}

// `{...rest}` carries `children` when the props pattern left it in: they are rendered there
function elementChildren(
  element: JSXElement,
  host: ITemplateHost,
  depth: number,
): string[] {
  const isRestSpread = spreadsName(element, host.restName);
  const carriesChildren =
    isRestSpread && host.childrenName === null && element.children.length === 0;
  if (carriesChildren) return [`${INDENT.repeat(depth + 1)}${host.slot()}`];
  return renderChildren(element.children, host, depth + 1);
}

export function takeExplicitChildren(element: JSXElement): Expression | null {
  if (element.children.length > 0) return null;
  const { attributes } = element.openingElement;
  for (let index = attributes.length - 1; index >= 0; index--) {
    const attribute = attributes[index];
    if (t.isJSXSpreadAttribute(attribute)) return null;
    if (
      !t.isJSXAttribute(attribute) ||
      !t.isJSXIdentifier(attribute.name, { name: 'children' })
    )
      continue;
    attributes.splice(index, 1);
    const { value } = attribute;
    return t.isJSXElement(value) || t.isJSXFragment(value)
      ? value
      : attributeValue(attribute);
  }
  return null;
}

function renderExplicitChildren(
  value: Expression,
  host: ITemplateHost,
  depth: number,
): string[] {
  if (containsJsx(value) || isNamed(value, host.childrenName))
    return renderExpression(value, host, depth, null);
  const pad = INDENT.repeat(depth);
  return host.dialect
    .node(expressionCode(value), host)
    .map(line => `${pad}${line}`);
}

function renderElement(
  element: JSXElement,
  host: ITemplateHost,
  depth: number,
): string[] {
  const tag = host.tagOf(element.openingElement.name);
  if (tag.kind === TAG_KIND.provider)
    return renderProvider(element, tag.context, host, depth);
  const explicit = host.dialect.rendersExplicitChildren?.(tag)
    ? takeExplicitChildren(element)
    : null;
  const { open, close } = host.dialect.element(element, tag, host);
  const pad = INDENT.repeat(depth);
  const children =
    explicit === null
      ? elementChildren(element, host, depth)
      : renderExplicitChildren(explicit, host, depth + 1);
  if (children.length === 0) return [`${pad}<${open} />`];
  return [`${pad}<${open}>`, ...children, `${pad}</${close}>`];
}

export function jsxToTemplate(
  returned: Expression,
  host: ITemplateHost,
): string {
  return host.dialect.wrap(renderExpression(returned, host, 1, null));
}
