// Kept apart from `template.ts` so element rendering stays focused and under the file limit
import type { NodePath } from '@babel/traverse';
import type {
  Expression,
  JSXAttribute,
  JSXElement,
  JSXSpreadAttribute,
  Node,
  ObjectExpression,
  TSType,
} from '@babel/types';
import { babelTypes as t, someNode } from '../../source-graph.ts';
import { printCode, stripExpressionTypes } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { containsJsx } from '../react-shapes.ts';
import { isWrapperTag } from '../host-wrapper-tag.ts';
import type { IPortRuntime } from './hooks.ts';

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
      isKeptClass?: boolean;
      propsType?: TSType;
    }
  | { kind: typeof TAG_KIND.provider; context: string };

export type IElementTag = Exclude<ITag, { kind: typeof TAG_KIND.provider }>;

type IEachInput = {
  lines: string[];
  item: string;
  list: Expression;
  key: Expression | null;
  host: ITemplateHost;
  depth: number;
};

// How a template language spells what JSX means
export type ITemplateDialect = {
  // Set for Vue, where `children` is no binding of the script
  isChildrenSlot?: boolean;
  // A line rendering the children held under `name`
  slot: (name: string, host: ITemplateHost) => string;
  slotFallback?: (
    expression: Expression,
    host: ITemplateHost,
    depth: number,
    render: (value: Expression, innerDepth: number) => string[],
  ) => string[] | null;
  conditional: (lines: string[], condition: string, depth: number) => string[];
  each?: (input: IEachInput) => string[];
  // The lines drawing the element `code` evaluates to, nothing while it is none
  node: (code: string, host: ITemplateHost) => string[];
  rendersExplicitChildren?: (tag: IElementTag) => boolean;
  text: (code: string) => string;
  attribute: (name: string, value: Expression, host: ITemplateHost) => string;
  jsxAttribute?: (
    name: string,
    value: Expression,
    host: ITemplateHost,
  ) => string | null;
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
  // Active loop variable name inside `.map()` bodies so event handlers stay inline
  loopItem?: string;
  // The copied helpers the component imports, for a template line that calls one
  runtime: Set<IPortRuntime>;
  // The line rendering the children, noted so the props pattern takes them
  slot: () => string;
  // The component's body and its prop names, to tell a child a prop function returned
  body: NodePath;
  source?: {
    file: string;
    readFile: import('../../source-graph.ts').IReadFile;
  };
  propNames: ReadonlySet<string>;
  // The props typed as an element, which the template draws instead of printing
  nodeProps: ReadonlySet<string>;
  hoist: (preferredName: string, value: Expression) => string;
  provide: (context: string, value: Expression) => void;
};

export const REF_PROP = 'ref';
export const KEY_PROP = 'key';

export const expressionCode = (expression: Expression): string =>
  printCode(stripExpressionTypes(expression));

export function isNamed(node: Node, name: string | null): boolean {
  return name !== null && t.isIdentifier(node, { name });
}

// A lower-case tag is a host one, JSX names a component in upper case
export const isHostTag = (tag: ITag): boolean =>
  tag.kind !== TAG_KIND.component ||
  tag.isView === true ||
  /^[a-z]/.test(tag.name);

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

// Kept apart so `renderAttribute` stays readable: one branch per ref kind
function renderRefAttribute(
  value: Expression,
  host: ITemplateHost,
  tag: ITag,
): string | null {
  // A string is the template ref of a child with a handle, as Vue spells it
  if (t.isStringLiteral(value)) return `${REF_PROP}="${value.value}"`;
  // The forwarded ref is the root `$el`. A ref the component keeps takes the node a host tag drew,
  // while a ref on a component reaches an instance this port does not build
  if (isNamed(value, host.refName)) return null;
  const isLocal = t.isIdentifier(value) && host.localRefs.has(value.name);
  if (isLocal && isHostTag(tag)) return host.dialect.hostRef(value.name, host);
  const isChildHandle =
    isLocal &&
    tag.kind === TAG_KIND.component &&
    (tag.hasHandle === true || isWrapperTag(host.body.scope, tag));
  if (isChildHandle && host.dialect.childRef)
    return host.dialect.childRef(value.name);
  return refuse('a ref other than the forwarded one');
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
  // A template attribute holds an expression, so markup inside one needs a dialect rule
  if (someNode(value, node => t.isJSXElement(node) || t.isJSXFragment(node))) {
    const lowered = host.dialect.jsxAttribute?.(name, value, host) ?? null;
    if (lowered !== null) return lowered;
    refuse('markup in an attribute: no rule');
  }
  if (name !== REF_PROP) {
    if (
      host.propNames.has(name) &&
      (t.isArrowFunctionExpression(value) || t.isFunctionExpression(value))
    ) {
      const [param] = value.params;
      const forwardsEvent =
        t.isIdentifier(param) &&
        someNode(
          value.body,
          node =>
            (t.isCallExpression(node) || t.isOptionalCallExpression(node)) &&
            t.isIdentifier(node.callee, { name }) &&
            node.arguments.some(arg =>
              t.isIdentifier(arg, { name: param.name }),
            ),
        );
      if (t.isIdentifier(param) && !param.typeAnnotation && forwardsEvent) {
        const callback = t.tsTypeQuery(t.identifier(name));
        const nonNullable = t.tsTypeReference(
          t.identifier('NonNullable'),
          t.tsTypeParameterInstantiation([callback]),
        );
        const parameters = t.tsTypeReference(
          t.identifier('Parameters'),
          t.tsTypeParameterInstantiation([nonNullable]),
        );
        param.typeAnnotation = t.tsTypeAnnotation(
          t.tsIndexedAccessType(
            parameters,
            t.tsLiteralType(t.numericLiteral(0)),
          ),
        );
      }
    }
    return host.dialect.attribute(name, value, host);
  }
  return renderRefAttribute(value, host, tag);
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
  const end =
    host.writtenRest === undefined
      ? attributes.indexOf(written[written.length - 1]) + 1
      : attributes.length;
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
