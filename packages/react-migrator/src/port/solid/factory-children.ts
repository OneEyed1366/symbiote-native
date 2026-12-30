// Projects a single wrapped child inside a Solid component factory, keeping props reactive
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  FunctionDeclaration,
  Identifier,
  JSXElement,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { assignedComponent } from '../assigned-component.ts';
import { shorthandProperty } from '../codegen.ts';
import {
  REF_ATTR,
  keepPropRefTypes,
  wrappedChild,
} from '../factory-children-helpers.ts';
import { factoryPrefixGetter } from '../factory-prefix.ts';
import { refuse } from '../ledger.ts';
import { type factoryParts } from '../named-factory.ts';
import { PROPS } from '../react-shapes.ts';
import { lowerImperativeHandles } from '../svelte/factory-children.ts';
import { factoryComponent, factoryElement } from '../vue-sfc/factory.ts';
import { PORT_RUNTIME, rewriteComponentHooks } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { hasHook, isLocalRef } from '../vue-sfc/nested-factory.ts';
import { attributeValue, isRefAttribute } from '../vue-sfc/template.ts';
import { SOLID_API, solidRefType } from './reactivity.ts';
import type { ISolidApi } from './reactivity.ts';

type IParts = ReturnType<typeof factoryParts>;

// Kept separate so `rewriteRefAttribute` stays a flat dispatch over local vs forwarded refs
export function localRefCallback(
  value: Identifier,
  body: NodePath<BlockStatement>,
): Expression {
  const param = t.identifier('value');
  const declaration = body.scope.getBinding(value.name)?.path;
  const init = declaration?.isVariableDeclarator()
    ? declaration.node.init
    : null;
  const [arg] = t.isCallExpression(init)
    ? (init.typeParameters?.params ?? [])
    : [];
  if (arg !== undefined) {
    const cloned = t.cloneNode(arg, true);
    const isNullable =
      t.isTSNullKeyword(cloned) ||
      (t.isTSUnionType(cloned) &&
        cloned.types.some(part => t.isTSNullKeyword(part)));
    param.typeAnnotation = t.tsTypeAnnotation(
      isNullable ? cloned : t.tsUnionType([cloned, t.tsNullKeyword()]),
    );
  }
  const assign = t.assignmentExpression(
    '=',
    t.memberExpression(t.cloneNode(value), t.identifier('current')),
    param,
  );
  return t.arrowFunctionExpression(
    [param],
    t.blockStatement([t.expressionStatement(assign)]),
  );
}

// Local `useRef` boxes receive a callback setter; forwarded refs go through `bindHostRefProp`
function rewriteRefAttribute(
  element: JSXElement,
  body: NodePath<BlockStatement>,
  rules: IHookRules,
  apis: Set<ISolidApi>,
): boolean {
  let hasRef = false;
  for (const attr of element.openingElement.attributes) {
    if (!t.isJSXAttribute(attr) || !isRefAttribute(attr)) continue;
    hasRef = true;
    const value = attributeValue(attr);
    if (value === null) return refuse('a component ref without a value');
    if (t.isIdentifier(value) && isLocalRef(value.name, body, rules)) {
      attr.value = t.jsxExpressionContainer(localRefCallback(value, body));
      continue;
    }
    rules.runtime.add(PORT_RUNTIME.hostRefProp);
    apis.add(SOLID_API.createMemo);
    attr.value = t.jsxExpressionContainer(
      t.callExpression(t.identifier(PORT_RUNTIME.hostRefProp), [
        t.callExpression(t.identifier(SOLID_API.createMemo), [
          t.arrowFunctionExpression([], value),
        ]),
      ]),
    );
  }
  return hasRef;
}

function redirectPropsAfterPrefix(
  body: NodePath<BlockStatement>,
  propsName: string,
  input: Identifier,
  first: number,
): void {
  const binding = body.scope.getBinding(propsName);
  const refs = binding ? binding.referencePaths.slice() : [];
  for (const refPath of refs) {
    const top = refPath.findParent(parent => parent.parentPath === body);
    const index = top?.isStatement() ? body.get('body').indexOf(top) : -1;
    if (index >= 0 && index < first) continue;
    refPath.replaceWith(t.cloneNode(input));
  }
}

function rewriteSplitReads(
  body: NodePath<BlockStatement>,
  names: string[],
  split: Identifier,
  memo: Statement,
): void {
  body.scope.crawl();
  for (const name of names) {
    const member = body.scope.getBinding(name);
    if (!member) continue;
    for (const refPath of member.referencePaths.slice()) {
      if (refPath.findParent(parent => parent.node === memo)) continue;
      refPath.replaceWith(
        t.memberExpression(
          t.callExpression(t.cloneNode(split), []),
          t.identifier(name),
        ),
      );
    }
  }
}

// Wrap prefix bindings in a memo so reducer-split props stay reactive on updates
function memoizePrefix(
  wrapper: IParts['wrapper'],
  rules: IHookRules,
  apis: Set<ISolidApi>,
): Identifier | null {
  const { body, props } = wrapper;
  if (!props || !t.isIdentifier(props)) return null;
  const input = body.scope.generateUidIdentifier(PROPS);
  const { first, names, getter } = factoryPrefixGetter(
    body,
    props.name,
    input,
    hasHook,
  );
  if (first <= 0 || names.length === 0) return null;
  redirectPropsAfterPrefix(body, props.name, input, first);
  const split = body.scope.generateUidIdentifier('split');
  apis.add(SOLID_API.createMemo);
  const memo = t.variableDeclaration('const', [
    t.variableDeclarator(
      split,
      t.callExpression(t.identifier(SOLID_API.createMemo), [getter]),
    ),
  ]);
  const readSplit = t.variableDeclaration('const', [
    t.variableDeclarator(
      t.objectPattern(names.map(shorthandProperty)),
      t.callExpression(t.cloneNode(split), []),
    ),
  ]);
  body.node.body.splice(0, first, memo, readSplit);
  rewriteSplitReads(body, names, split, memo);
  body.node.body.splice(1, 1);
  return input;
}

function tryProjectedParts(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
): { parts: IParts; child: JSXElement } | null {
  let wrapper: IParts['wrapper'];
  let view: IParts['view'];
  try {
    wrapper = factoryComponent(fn, rules, argument =>
      assignedComponent(argument, fn),
    );
    view = factoryElement(wrapper.body, { allowsChildren: true });
  } catch {
    return null;
  }
  if (view.element.children.length === 0) return null;
  const parts: IParts = { wrapper, view, local: undefined };
  try {
    const { child } = wrappedChild(parts, {
      allowsOuterRef: true,
      allowsDirectProps: true,
    });
    return { parts, child };
  } catch {
    return null;
  }
}

function replaceForwardedRef(wrapper: IParts['wrapper']): void {
  const { body, props, refName } = wrapper;
  if (refName === null) return;
  if (!props) return refuse('a forwarded ref without a props parameter');
  const ref = t.memberExpression(
    t.identifier(props.name),
    t.identifier(REF_ATTR),
  );
  const binding = body.scope.getBinding(refName);
  for (const path of binding?.referencePaths ?? [])
    path.replaceWith(t.cloneNode(ref));
}

export function portSolidProjectedFactory(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  apis: Set<ISolidApi>,
): { component: Expression; hasRef: boolean } | null {
  const found = tryProjectedParts(fn, rules);
  if (!found) return null;
  const { parts, child } = found;
  const { wrapper, view } = parts;
  replaceForwardedRef(wrapper);
  const { body, props, refName } = wrapper;
  const hasOuterRef = rewriteRefAttribute(view.element, body, rules, apis);
  const hasInnerRef = rewriteRefAttribute(child, body, rules, apis);
  const nextRules = { ...rules };
  keepPropRefTypes(wrapper, nextRules.react, arg => {
    apis.add(SOLID_API.ref);
    return solidRefType(arg);
  });
  const input = memoizePrefix(wrapper, nextRules, apis);
  const hasHandle = lowerImperativeHandles(body, nextRules);
  rewriteComponentHooks(body, nextRules);
  const param = input ?? props;
  if (param && props?.typeAnnotation)
    param.typeAnnotation = props.typeAnnotation;
  return {
    component: t.arrowFunctionExpression(param ? [param] : [], body.node),
    hasRef: hasOuterRef || hasInnerRef || hasHandle || refName !== null,
  };
}
