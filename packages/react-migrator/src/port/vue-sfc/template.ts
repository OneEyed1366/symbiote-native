// JSX returned by a React component as a template, one rule per JSX form, spelled by a dialect
import type {
  Expression,
  JSXAttribute,
  JSXElement,
  JSXExpressionContainer,
  JSXSpreadAttribute,
  Node,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode, stripExpressionTypes } from '../codegen.ts';
import { refuse } from '../ledger.ts';

export const TAG_KIND = {
  native: 'native',
  component: 'component',
  provider: 'provider',
} as const;

export type ITag =
  | { kind: typeof TAG_KIND.native; viewName: string }
  | { kind: typeof TAG_KIND.component; name: string }
  | { kind: typeof TAG_KIND.provider; context: string };

export type IElementTag = Exclude<ITag, { kind: typeof TAG_KIND.provider }>;

// How a template language spells what JSX means
export type ITemplateDialect = {
  // A line rendering the children held under `name`
  slot: (name: string) => string;
  conditional: (lines: string[], condition: string, depth: number) => string[];
  text: (code: string) => string;
  attribute: (name: string, value: Expression, host: ITemplateHost) => string;
  // null: the target hands the rest on without writing it
  spread: (code: string, isRest: boolean) => string | null;
  // What an element opens with, its attributes included, and the name that closes it
  element: (element: JSXElement, tag: IElementTag, host: ITemplateHost) => { open: string; close: string };
  wrap: (lines: string[]) => string;
};

// What the component around the JSX knows: names its props were bound to, where hoisted code goes
export type ITemplateHost = {
  dialect: ITemplateDialect;
  tagOf: (name: JSXElement['openingElement']['name']) => ITag;
  childrenName: string | null;
  restName: string | null;
  refName: string | null;
  // The line rendering the children, noted so the props pattern takes them
  slot: () => string;
  hoist: (preferredName: string, value: Expression) => string;
  provide: (context: string, value: Expression) => void;
};

export const INDENT = '  ';
const REF_PROP = 'ref';
const VALUE_PROP = 'value';

export const kebab = (name: string): string => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
export const expressionCode = (expression: Expression): string =>
  printCode(stripExpressionTypes(expression));

function isNullish(node: Node): boolean {
  return t.isNullLiteral(node) || t.isIdentifier(node, { name: 'undefined' });
}

function isNamed(node: Node, name: string | null): boolean {
  return name !== null && t.isIdentifier(node, { name });
}

export function attributeValue(attribute: JSXAttribute): Expression | null {
  const { value } = attribute;
  if (value === null || value === undefined) return t.booleanLiteral(true);
  if (t.isStringLiteral(value)) return value;
  if (t.isJSXExpressionContainer(value) && t.isExpression(value.expression)) return value.expression;
  return refuse(`attribute value of kind ${value.type}`);
}

function renderSpread(attribute: JSXSpreadAttribute, host: ITemplateHost): string | null {
  const isRest = isNamed(attribute.argument, host.restName);
  return host.dialect.spread(expressionCode(attribute.argument), isRest);
}

function renderAttribute(attribute: JSXAttribute, host: ITemplateHost): string | null {
  if (!t.isJSXIdentifier(attribute.name)) return refuse('namespaced JSX attribute');
  const name = attribute.name.name;
  const value = attributeValue(attribute);
  if (value === null) return null;
  if (name === REF_PROP) {
    return isNamed(value, host.refName) ? null : refuse('a ref other than the forwarded one');
  }
  return host.dialect.attribute(name, value, host);
}

export function renderAttributes(element: JSXElement, host: ITemplateHost): string {
  const rendered = element.openingElement.attributes.map((attribute) =>
    t.isJSXSpreadAttribute(attribute)
      ? renderSpread(attribute, host)
      : renderAttribute(attribute, host),
  );
  return rendered.filter((each) => each !== null).map((each) => ` ${each}`).join('');
}

function withCondition(lines: string[], condition: string | null, host: ITemplateHost, depth: number) {
  return condition === null ? lines : host.dialect.conditional(lines, condition, depth);
}

function renderContainer(container: JSXExpressionContainer, host: ITemplateHost, depth: number) {
  const { expression } = container;
  if (t.isJSXEmptyExpression(expression)) return [];
  if (isNamed(expression, host.childrenName)) return [`${INDENT.repeat(depth)}${host.slot()}`];
  return renderExpression(expression, host, depth, null);
}

function renderExpression(
  expression: Expression,
  host: ITemplateHost,
  depth: number,
  condition: string | null,
): string[] {
  if (t.isConditionalExpression(expression) && isNullish(expression.alternate)) {
    const test = expressionCode(expression.test);
    return renderExpression(expression.consequent, host, depth, test);
  }
  if (t.isLogicalExpression(expression, { operator: '&&' })) {
    return renderExpression(expression.right, host, depth, expressionCode(expression.left));
  }
  if (isNamed(expression, host.childrenName)) {
    return withCondition([`${INDENT.repeat(depth)}${host.slot()}`], condition, host, depth);
  }
  if (t.isJSXElement(expression)) {
    return withCondition(renderElement(expression, host, depth), condition, host, depth);
  }
  if (t.isJSXFragment(expression)) {
    return withCondition(renderChildren(expression.children, host, depth), condition, host, depth);
  }
  const text = [`${INDENT.repeat(depth)}${host.dialect.text(expressionCode(expression))}`];
  return withCondition(text, condition, host, depth);
}

function renderChildren(children: JSXElement['children'], host: ITemplateHost, depth: number) {
  return children.flatMap((child): string[] => {
    if (t.isJSXText(child)) {
      const text = child.value.replace(/\s+/g, ' ').trim();
      return text === '' ? [] : [`${INDENT.repeat(depth)}${text}`];
    }
    if (t.isJSXExpressionContainer(child)) return renderContainer(child, host, depth);
    if (t.isJSXElement(child)) return renderElement(child, host, depth);
    if (t.isJSXFragment(child)) return renderChildren(child.children, host, depth);
    return refuse(`JSX child of kind ${child.type}`);
  });
}

// A context Provider leaves no element: its value is provided in setup and its children stay
function renderProvider(element: JSXElement, context: string, host: ITemplateHost, depth: number) {
  const valueAttribute = element.openingElement.attributes.find(
    (each): each is JSXAttribute => t.isJSXAttribute(each) && t.isJSXIdentifier(each.name, { name: VALUE_PROP }),
  );
  const value = valueAttribute ? attributeValue(valueAttribute) : null;
  if (value === null) return refuse(`${context}.Provider without a value`);
  host.provide(context, value);
  return renderChildren(element.children, host, depth);
}

export function spreadsName(element: JSXElement, name: string | null): boolean {
  return element.openingElement.attributes.some(
    (each) => t.isJSXSpreadAttribute(each) && isNamed(each.argument, name),
  );
}

export const isRefAttribute = (attribute: JSXAttribute): boolean =>
  t.isJSXIdentifier(attribute.name, { name: REF_PROP });

export const hasRefAttribute = (element: JSXElement): boolean =>
  element.openingElement.attributes.some((each) => t.isJSXAttribute(each) && isRefAttribute(each));

// `{...rest}` carries `children` when the props pattern left it in: they are rendered there
function elementChildren(element: JSXElement, host: ITemplateHost, depth: number): string[] {
  const isRestSpread = spreadsName(element, host.restName);
  if (isRestSpread && depth !== 1) return refuse('rest props spread below the root element');
  const carriesChildren = isRestSpread && host.childrenName === null && element.children.length === 0;
  if (carriesChildren) return [`${INDENT.repeat(depth + 1)}${host.slot()}`];
  return renderChildren(element.children, host, depth + 1);
}

function renderElement(element: JSXElement, host: ITemplateHost, depth: number): string[] {
  const tag = host.tagOf(element.openingElement.name);
  if (tag.kind === TAG_KIND.provider) return renderProvider(element, tag.context, host, depth);
  const { open, close } = host.dialect.element(element, tag, host);
  const pad = INDENT.repeat(depth);
  const children = elementChildren(element, host, depth);
  if (children.length === 0) return [`${pad}<${open} />`];
  return [`${pad}<${open}>`, ...children, `${pad}</${close}>`];
}

export function jsxToTemplate(returned: Expression, host: ITemplateHost): string {
  return host.dialect.wrap(renderExpression(returned, host, 1, null));
}
