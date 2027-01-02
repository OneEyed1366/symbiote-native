// `React.createElement` в скомпилированном пакете переводится в JSX до разбора классов
import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  Expression,
  Node,
  JSXElement,
  JSXIdentifier,
  JSXMemberExpression,
  JSXOpeningElement,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { NAMESPACE, reactImportOf } from './react-shapes.ts';
import type { IReactBindings } from './react-shapes.ts';

type IPlainTag = JSXIdentifier | JSXMemberExpression;
type IAttr = JSXOpeningElement['attributes'][number];

function tagOf(node: Expression): IPlainTag | null {
  const parts: string[] = [];
  let current: Expression = node;
  while (t.isMemberExpression(current) && !current.computed) {
    if (!t.isIdentifier(current.property) || !t.isExpression(current.object))
      return null;
    parts.unshift(current.property.name);
    current = current.object;
  }
  let base: string | null = null;
  if (t.isIdentifier(current)) base = current.name;
  else if (t.isStringLiteral(current)) base = current.value;
  if (base === null) return null;
  let tag: IPlainTag = t.jsxIdentifier(base);
  for (const part of parts)
    tag = t.jsxMemberExpression(tag, t.jsxIdentifier(part));
  return tag;
}

function isCreateElementCall(
  path: NodePath<CallExpression>,
  react: IReactBindings,
): boolean {
  const { callee } = path.node;
  if (t.isIdentifier(callee))
    return reactImportOf(path, callee.name, react) === 'createElement';
  if (!t.isMemberExpression(callee) || callee.computed) return false;
  if (!t.isIdentifier(callee.object)) return false;
  if (!t.isIdentifier(callee.property, { name: 'createElement' })) return false;
  return reactImportOf(path, callee.object.name, react) === NAMESPACE;
}

function propAttribute(prop: Node): IAttr | null {
  if (t.isSpreadElement(prop))
    return t.isExpression(prop.argument)
      ? t.jsxSpreadAttribute(prop.argument)
      : null;
  if (!t.isObjectProperty(prop)) return null;
  let name: JSXIdentifier | null = null;
  if (t.isIdentifier(prop.key)) name = t.jsxIdentifier(prop.key.name);
  else if (t.isStringLiteral(prop.key)) name = t.jsxIdentifier(prop.key.value);
  if (name === null || prop.computed) return null;
  if (t.isStringLiteral(prop.value)) return t.jsxAttribute(name, prop.value);
  if (t.isExpression(prop.value))
    return t.jsxAttribute(name, t.jsxExpressionContainer(prop.value));
  return null;
}

function propsAttributes(
  propsArg: CallExpression['arguments'][number] | undefined,
): IAttr[] | null {
  if (propsArg === undefined || t.isNullLiteral(propsArg)) return [];
  if (t.isObjectExpression(propsArg)) {
    const result: IAttr[] = [];
    for (const prop of propsArg.properties) {
      const attribute = propAttribute(prop);
      if (attribute === null) return null;
      result.push(attribute);
    }
    return result;
  }
  if (
    t.isExpression(propsArg) &&
    !t.isIdentifier(propsArg, { name: 'undefined' })
  )
    return [t.jsxSpreadAttribute(propsArg)];
  return [];
}

function jsxFromCall(call: CallExpression): JSXElement | null {
  const [typeArg, propsArg, ...childArgs] = call.arguments;
  if (!typeArg || !t.isExpression(typeArg)) return null;
  const name = tagOf(typeArg);
  const attributes = propsAttributes(propsArg);
  if (name === null || attributes === null) return null;
  const children: JSXElement['children'] = [];
  for (const child of childArgs) {
    if (t.isJSXElement(child) || t.isJSXFragment(child)) children.push(child);
    else if (t.isExpression(child))
      children.push(t.jsxExpressionContainer(child));
  }
  const isSelfClosing = children.length === 0;
  const opening = t.jsxOpeningElement(name, attributes, isSelfClosing);
  const closing = isSelfClosing ? null : t.jsxClosingElement(name);
  return t.jsxElement(opening, closing, children, isSelfClosing);
}

export function lowerCreateElementCalls(
  statement: NodePath,
  react: IReactBindings,
): void {
  statement.traverse({
    CallExpression: {
      exit(path) {
        if (!isCreateElementCall(path, react)) return;
        const jsx = jsxFromCall(path.node);
        if (jsx !== null) path.replaceWith(jsx);
      },
    },
  });
}
