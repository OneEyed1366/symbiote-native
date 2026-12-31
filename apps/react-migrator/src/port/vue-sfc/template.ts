// JSX returned by a React component as a template, one rule per JSX form, spelled by a dialect
import type {
  ConditionalExpression,
  Expression,
  JSXAttribute,
  JSXElement,
  JSXExpressionContainer,
  Node,
} from '@babel/types';
import { babelTypes as t, traverse } from '../../source-graph.ts';
import { shorthandProperty } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { containsJsx } from '../react-shapes.ts';
import { isLocalRenderCall, isRenderPropValue } from './render-prop.ts';
import type { NodePath } from '@babel/traverse';
import { REACT_NATIVE_MODULE } from './sfc-imports.ts';
import {
  KEY_PROP,
  REF_PROP,
  TAG_KIND,
  attributeValue,
  expressionCode,
  isHostTag,
  isNamed,
  renderAttributes,
} from './template-attributes.ts';
import type {
  IElementTag,
  ITag,
  ITemplateDialect,
  ITemplateHost,
} from './template-attributes.ts';

export {
  KEY_PROP,
  TAG_KIND,
  attributeValue,
  expressionCode,
  isHostTag,
  renderAttributes,
};
export type { IElementTag, ITag, ITemplateDialect, ITemplateHost };

export const INDENT = '  ';
const VALUE_PROP = 'value';

export const kebab = (name: string): string =>
  name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);

export function isNullish(node: Node): boolean {
  return t.isNullLiteral(node) || t.isIdentifier(node, { name: 'undefined' });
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

// Kept apart from `renderExpression` so branching stays readable in one screen
function renderExpressionLeaf(
  expression: Expression,
  host: ITemplateHost,
  depth: number,
  condition: string | null,
): string[] {
  // A prop holding an element, or what a render prop returned, is drawn as the element it is
  const isNode =
    t.isIdentifier(expression) && host.nodeProps.has(expression.name);
  const isRenderResult =
    expression.extra?.hookResult ||
    isRenderPropValue(host.body, expression, host.propNames) ||
    isLocalRenderCall(expression, host.body);
  if (isNode || isRenderResult) {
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

function renderConditional(
  expression: ConditionalExpression,
  host: ITemplateHost,
  depth: number,
  condition: string | null,
): string[] | null {
  const test = expressionCode(expression.test);
  if (isNullish(expression.alternate)) {
    return renderExpression(expression.consequent, host, depth, test);
  }
  if (!containsJsx(expression)) return null;
  const pad = INDENT.repeat(depth);
  const yes = renderExpression(expression.consequent, host, depth + 1, null);
  const no = renderExpression(expression.alternate, host, depth + 1, null);
  const branches = host.dialect.isChildrenSlot
    ? [
        ...host.dialect.conditional(yes, test, depth),
        `${pad}<template v-else>`,
        ...no,
        `${pad}</template>`,
      ]
    : [`${pad}{#if ${test}}`, ...yes, `${pad}{:else}`, ...no, `${pad}{/if}`];
  return withCondition(branches, condition, host, depth);
}

function rewriteBoundRefs(
  expression: Expression,
  bound: ReadonlySet<string>,
  itemName: string,
): Expression {
  const statement = t.expressionStatement(expression);
  const wrapped = t.file(t.program([statement]));
  traverse(wrapped, {
    TSType: path => path.skip(),
    Identifier(path) {
      if (!bound.has(path.node.name) || !path.isReferencedIdentifier()) return;
      if (path.scope.hasBinding(path.node.name)) return;
      if (path.parentPath?.isObjectProperty({ shorthand: true })) {
        path.parentPath.node.shorthand = false;
      }
      path.replaceWith(
        t.memberExpression(
          t.identifier(itemName),
          t.identifier(path.node.name),
        ),
      );
      path.skip();
    },
  });
  return statement.expression;
}

function mappedItemObject(bound: ReadonlySet<string>) {
  return t.objectExpression([...bound].map(shorthandProperty));
}

function unpackMapCallback(callback: Node) {
  if (!t.isArrowFunctionExpression(callback)) return null;
  const bound = new Set<string>();
  for (const param of callback.params) {
    if (!t.isIdentifier(param)) return null;
    bound.add(param.name);
  }
  const params = callback.params.map(p => t.cloneNode(p, true));
  if (t.isJSXElement(callback.body)) {
    return {
      bound,
      element: t.cloneNode(callback.body, true),
      callback: t.arrowFunctionExpression(params, mappedItemObject(bound)),
    };
  }
  if (!t.isBlockStatement(callback.body)) return null;
  const stmts = callback.body.body;
  const last = stmts.at(-1);
  if (!t.isReturnStatement(last) || !t.isJSXElement(last.argument)) return null;
  if (stmts.slice(0, -1).some(s => t.isReturnStatement(s))) return null;
  for (const stmt of stmts.slice(0, -1)) {
    if (!t.isVariableDeclaration(stmt)) continue;
    for (const decl of stmt.declarations) {
      if (t.isIdentifier(decl.id)) bound.add(decl.id.name);
    }
  }
  const clonedBody = t.cloneNode(callback.body, true);
  const clonedLast = clonedBody.body.at(-1);
  if (t.isReturnStatement(clonedLast))
    clonedLast.argument = mappedItemObject(bound);
  return {
    bound,
    element: t.cloneNode(last.argument, true),
    callback: t.arrowFunctionExpression(params, clonedBody),
  };
}

function renderMapList(
  expression: Expression,
  host: ITemplateHost,
  depth: number,
  condition: string | null,
): string[] | null {
  const each = host.dialect.each;
  if (!each || !t.isCallExpression(expression)) return null;
  const { callee } = expression;
  if (
    !t.isMemberExpression(callee, { computed: false }) ||
    !t.isIdentifier(callee.property, { name: 'map' })
  )
    return null;
  const unpacked = unpackMapCallback(expression.arguments[0]);
  if (unpacked === null) return null;
  const { bound, element, callback } = unpacked;
  const item = host.body.scope.generateUid('item');
  const { attributes } = element.openingElement;
  const keyIndex = attributes.findIndex(
    attr =>
      t.isJSXAttribute(attr) &&
      t.isJSXIdentifier(attr.name, { name: KEY_PROP }),
  );
  const removedKey = keyIndex === -1 ? null : attributes.splice(keyIndex, 1)[0];
  const rawKey = t.isJSXAttribute(removedKey)
    ? attributeValue(removedKey)
    : null;
  const key = rawKey === null ? null : rewriteBoundRefs(rawKey, bound, item);
  rewriteBoundRefs(element, bound, item);
  const list = t.callExpression(
    t.memberExpression(t.cloneNode(callee.object, true), t.identifier('map')),
    [callback],
  );
  const lines = renderElement(element, { ...host, loopItem: item }, depth);
  return withCondition(
    each({ lines, item, list, key, host, depth }),
    condition,
    host,
    depth,
  );
}

function renderExpression(
  expression: Expression,
  host: ITemplateHost,
  depth: number,
  condition: string | null,
): string[] {
  if (t.isConditionalExpression(expression)) {
    const rendered = renderConditional(expression, host, depth, condition);
    if (rendered !== null) return rendered;
  }
  if (t.isLogicalExpression(expression, { operator: '&&' })) {
    return renderExpression(
      expression.right,
      host,
      depth,
      expressionCode(expression.left),
    );
  }
  const mapped = renderMapList(expression, host, depth, condition);
  if (mapped !== null) return mapped;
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
  const fallback = host.dialect.slotFallback?.(
    expression,
    host,
    depth,
    (value, innerDepth) => renderExpression(value, host, innerDepth, null),
  );
  if (fallback !== null && fallback !== undefined) {
    return withCondition(fallback, condition, host, depth);
  }
  return renderExpressionLeaf(expression, host, depth, condition);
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
  if (element.extra?.forwardsListSlots) {
    const pad = INDENT.repeat(depth + 1);
    return [
      `${pad}<template v-for="(_, name) in $slots" #[name]="scope">`,
      `${pad}${INDENT}<slot :name="name" v-bind="scope" />`,
      `${pad}</template>`,
    ];
  }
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

export function listRenderer(root: NodePath<JSXElement>) {
  const opening = root.get('openingElement');
  if (!opening.get('name').referencesImport(REACT_NATIVE_MODULE, 'FlatList'))
    return null;
  return opening.node.attributes.find(
    attribute =>
      t.isJSXAttribute(attribute) &&
      t.isJSXIdentifier(attribute.name, { name: 'renderScrollComponent' }),
  );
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
  const name = element.openingElement.name;
  const isPropTag =
    host.dialect.isChildrenSlot &&
    t.isJSXIdentifier(name) &&
    host.propNames.has(name.name);
  const { open, close } = isPropTag
    ? {
        open: `component :is="${name.name}"${renderAttributes(element, host)}`,
        close: 'component',
      }
    : host.dialect.element(element, tag, host);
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
