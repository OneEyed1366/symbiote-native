import type { NodePath } from '@babel/traverse';
import type { BlockStatement, Expression, JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { isHookResult } from '../vue-sfc/component-ref.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { isLocalRef } from '../vue-sfc/nested-factory.ts';
import { declaredRefNames, takeAttributes } from '../vue-sfc/host-refs.ts';
import {
  hasOnlyRefAttributeUses,
  unmergeMemoizedRef,
} from '../vue-sfc/memoized-combined-ref.ts';
import {
  attributeValue,
  expressionCode,
  isRefAttribute,
  refNameOf,
  refValueOf,
  spreadsName,
  TAG_KIND,
  type ITag,
  type ITemplateHost,
} from '../vue-sfc/template.ts';
import {
  callbackCalledByBox,
  takeComponentPropRef,
} from './callback-ref-exports.ts';

// `ref` на сохранённый класс остаётся prop, т.к. `kept-view` отдаёт через него экземпляр класса
export function lowerSvelteComponentRef(
  element: JSXElement,
  tag: ITag,
  host: ITemplateHost,
  addBridge: (name: string) => void,
): { target: JSXElement; propRef: string } {
  if (tag.kind !== TAG_KIND.component) return { target: element, propRef: '' };
  if (tag.isKeptClass) {
    const refValue = refValueOf(element);
    const suffix = refValue ? ` ref={${expressionCode(refValue)}}` : '';
    const cleaned = takeAttributes(element, isRefAttribute).rest;
    return { target: cleaned, propRef: suffix };
  }
  const target = projectComponentRef(element, host);
  const propRef =
    takeComponentPropRef(target, host, addBridge) ||
    (tag.hasHandle === true
      ? ''
      : takeComponentHookRef(target, host, addBridge, element));
  return { target, propRef };
}

function refTargetOf(
  value: Expression | null,
): { name: string; expression: string } | null {
  if (t.isIdentifier(value))
    return { name: value.name, expression: value.name };
  if (
    t.isMemberExpression(value, { computed: false }) &&
    t.isIdentifier(value.object) &&
    t.isIdentifier(value.property, { name: 'current' })
  ) {
    return { name: value.object.name, expression: expressionCode(value) };
  }
  return null;
}

function isHookRefInHost(
  element: JSXElement,
  name: string,
  host: ITemplateHost,
): boolean {
  let matched = false;
  host.body.traverse({
    JSXAttribute(path) {
      if (matched || !isRefAttribute(path.node)) return;
      if (path.parentPath.parentPath?.node !== element) return;
      const target = refTargetOf(attributeValue(path.node));
      if (!target || target.name !== name) return;
      if (isHookResult(path, t.identifier(name))) matched = true;
    },
  });
  return matched;
}

// Lowers a hook-returned ref callback or local callback-ref box through `takeComponentPropRef`
function takeComponentHookRef(
  element: JSXElement,
  host: ITemplateHost,
  addBridge: (name: string) => void,
  sourceElement: JSXElement = element,
): string {
  const target = refTargetOf(refValueOf(element));
  if (!target) return '';
  const { name, expression } = target;
  if (name === host.refName || host.propNames.has(name)) return '';
  const isLocal = host.localRefs.has(name);
  const block = host.body.isFunction() ? host.body.get('body') : host.body;
  const isBox =
    isLocal &&
    name !== host.mergedRef &&
    block.isBlockStatement() &&
    callbackCalledByBox(block.node.body, name) !== null;
  if (isLocal ? !isBox : !isHookRefInHost(sourceElement, name, host)) return '';
  const { rest, taken } = takeAttributes(element, isRefAttribute);
  if (taken.length === 0) return '';
  const localRefs = isBox
    ? new Set([...host.localRefs].filter(each => each !== name))
    : host.localRefs;
  const widened: ITemplateHost = {
    ...host,
    localRefs,
    propNames: new Set([...host.propNames, name]),
  };
  const synthetic = t.jsxElement(
    t.jsxOpeningElement(
      element.openingElement.name,
      [
        t.jsxAttribute(
          t.jsxIdentifier('ref'),
          t.jsxExpressionContainer(t.identifier(name)),
        ),
      ],
      element.openingElement.selfClosing,
    ),
    element.closingElement,
    element.children,
  );
  const directive = takeComponentPropRef(synthetic, widened, addBridge);
  if (!directive) return '';
  element.openingElement.attributes = rest.openingElement.attributes;
  return expression === name
    ? directive
    : directive.replace(`(${name})}`, `(${expression})}`);
}

function tryDropForwarded(
  stmt: NodePath,
  refName: string,
  body: NodePath<BlockStatement>,
  rules: IHookRules,
): string | null {
  if (!stmt.isVariableDeclaration()) return null;
  const declarator = stmt.node.declarations.find(
    ({ id, init }) =>
      t.isIdentifier(id) &&
      t.isCallExpression(init) &&
      init.arguments.length >= 2 &&
      init.arguments.some(arg => t.isIdentifier(arg, { name: refName })),
  );
  if (!declarator) return null;
  const { id, init } = declarator;
  if (!t.isIdentifier(id) || !t.isCallExpression(init)) return null;
  // `unmergeRefs` in `settleRefs` owns `useRef` + forwarded `ref` pairs, so leave them untouched
  if (init.arguments.length === 2) {
    const names = init.arguments.flatMap(arg =>
      t.isIdentifier(arg) ? [arg.name] : [],
    );
    const other = names.find(name => name !== refName);
    if (other !== undefined && isLocalRef(other, body, rules)) return null;
  }
  const binding = body.scope.getBinding(id.name);
  if (!binding || !hasOnlyRefAttributeUses(binding)) return null;
  const firstAttr = binding.referencePaths[0].parentPath?.parentPath;
  if (!firstAttr?.isJSXAttribute() || !isHookResult(firstAttr, id)) return null;
  init.arguments = init.arguments.filter(
    arg => !t.isIdentifier(arg, { name: refName }),
  );
  return id.name;
}

// Reuses Vue's memoized combined-ref lowering, and drops forwarded `ref` from combined-ref hooks
// because Svelte passes caller `{@attach}` through rest instead of a `ref` prop binding
export function unmergeSvelteMemoizedRef(
  body: NodePath<BlockStatement>,
  props: { refName: string | null },
  rules: IHookRules,
): string | null {
  const memoized = unmergeMemoizedRef(
    { body, props },
    rules,
    declaredRefNames(body, rules),
  );
  if (memoized !== null || props.refName === null) return memoized;
  for (const stmt of body.get('body')) {
    const dropped = tryDropForwarded(stmt, props.refName, body, rules);
    if (dropped !== null) return dropped;
  }
  return null;
}

// The rest spread carries `{@attach}` through a wrapper that renames `ref`
// Drop `prop={prop}` when `ref={prop}` already binds it so wrappers do not attach it twice
function projectComponentRef(
  element: JSXElement,
  host: ITemplateHost,
): JSXElement {
  const { refName, restName } = host;
  const hasRestRef = refName !== null && spreadsName(element, restName);
  const boundRef = refNameOf(element);
  const propRef =
    boundRef !== null &&
    boundRef !== refName &&
    !host.localRefs.has(boundRef) &&
    host.propNames.has(boundRef)
      ? boundRef
      : null;
  if (!hasRestRef && propRef === null) return element;
  return takeAttributes(element, attribute => {
    if (isRefAttribute(attribute)) return false;
    const value = attributeValue(attribute);
    if (!t.isIdentifier(value)) return false;
    if (hasRestRef && value.name === refName) return true;
    return (
      value.name === propRef &&
      t.isJSXIdentifier(attribute.name, { name: value.name })
    );
  }).rest;
}
