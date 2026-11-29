// One React function component as a Solid component: the body runs once, the JSX stays reactive
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  Function as IFunction,
  JSXAttribute,
  JSXElement,
  ReturnStatement,
  TSTypeAnnotation,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { snapshotReads } from '../pair-reactivity.ts';
import { componentShape, propsTypeOf } from '../vue-sfc/component.ts';
import type { IProps } from '../vue-sfc/component.ts';
import { PORT_RUNTIME, rewriteComponentHooks } from '../vue-sfc/hooks.ts';
import { TAG_KIND, isRefAttribute, spreadsName } from '../vue-sfc/template.ts';
import {
  dropForwardedRef,
  renameTag,
  rewritePropReads,
  tagNameOf,
  typeHandlers,
  valueAttribute,
} from '../vue-tsx/component.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';
import { SOLID_API } from './reactivity.ts';
import type { ISolidApi } from './reactivity.ts';

const PROPS = 'props';
const CHILDREN = 'children';
const VIEW_ATTRIBUTE = 'view';
const REF = 'ref';
const HOST_MODULE = '@symbiote-native/solid';
const HOST_TYPE = 'IHostInstance';
export const SOLID_REF_NOTE = 'the forwarded ref is the `ref` prop';

// A native view is `<NativeView view={Local}>`, an intrinsic its host tag, a Provider stays one
function rewriteElement(path: NodePath<JSXElement>, input: ITsxComponentInput, providers: JSXAttribute[]) {
  const { node } = path;
  const tag = input.tagOf(node.openingElement.name);
  if (tag.kind === TAG_KIND.provider) {
    providers.push(valueAttribute(node) ?? refuse('Provider without a value'));
    return;
  }
  if (tag.kind === TAG_KIND.native) {
    const local = tagNameOf(node);
    const propsAlias = input.nativePropsOf(local);
    if (propsAlias !== null) typeHandlers(node, propsAlias);
    const view = t.jsxAttribute(t.jsxIdentifier(VIEW_ATTRIBUTE), t.jsxExpressionContainer(t.identifier(local)));
    node.openingElement.attributes.unshift(view);
    renameTag(node, PORT_RUNTIME.nativeView);
    input.rules.runtime.add(PORT_RUNTIME.nativeView);
    return;
  }
  if (tag.name !== tagNameOf(node)) renameTag(node, tag.name);
}

// A rest spread on the same element carries the caller's `ref`, else it is read off the props
function forwardRefAttribute(path: NodePath<JSXAttribute>, props: IProps, forwarded: () => Expression) {
  const element = path.parentPath.parentPath?.node;
  const isCarried = t.isJSXElement(element) && spreadsName(element, props.restName);
  const { value } = path.node;
  const ref = t.isJSXExpressionContainer(value) ? value.expression : null;
  const isForwarded = isRefAttribute(path.node) && t.isIdentifier(ref, { name: props.refName ?? undefined });
  if (isCarried || !isForwarded || props.refName === null) {
    dropForwardedRef(path, props.refName);
    return false;
  }
  path.node.value = t.jsxExpressionContainer(forwarded());
  return true;
}

// Solid has no attribute fallthrough, so rest props stay a spread
function rewriteJsx(returned: NodePath<ReturnStatement>, input: ITsxComponentInput, props: IProps, ref: () => Expression) {
  const providers: JSXAttribute[] = [];
  let isRefRead = false;
  returned.traverse({
    JSXAttribute: (path) => {
      if (forwardRefAttribute(path, props, ref)) isRefRead = true;
    },
    JSXElement: { exit: (path) => rewriteElement(path, input, providers) },
  });
  return { providers, isRefRead };
}

type ISignature = {
  props: IProps;
  propsName: string;
  declaredType: TSTypeAnnotation | null;
  isRefRead: boolean;
};

// Kept apart so the component port reads as its steps: this one builds the `props` signature
function rewriteSignature(fn: NodePath<IFunction>, body: NodePath<BlockStatement>, apis: Set<ISolidApi>, parts: ISignature) {
  const { props, propsName, declaredType, isRefRead } = parts;
  // The destructured names leave with the pattern, so the rest can take its own name again
  const param = t.identifier(propsName);
  param.typeAnnotation = declaredType;
  // React keeps `ref` out of the props type, so a port that reads `props.ref` has to declare it
  if (isRefRead && declaredType !== null) {
    apis.add(SOLID_API.ref);
    const host = t.tsImportType(t.stringLiteral(HOST_MODULE), t.identifier(HOST_TYPE));
    const refType = t.tsTypeReference(t.identifier(SOLID_API.ref), t.tsTypeParameterInstantiation([host]));
    const member = t.tsPropertySignature(t.identifier(REF), t.tsTypeAnnotation(refType));
    member.optional = true;
    const widened = t.tsIntersectionType([declaredType.typeAnnotation, t.tsTypeLiteral([member])]);
    param.typeAnnotation = t.tsTypeAnnotation(widened);
  }
  fn.node.params = [param];
  fn.scope.crawl();
  // The rest of a React rest spread, with the children in it unless the pattern named them
  if (props.restName !== null) {
    apis.add(SOLID_API.splitProps);
    // A ref read off the props is named too, or the element spreading the rest would take it again
    const named = [...props.names, ...(props.childrenName === null ? [] : [CHILDREN]), ...(isRefRead ? [REF] : [])];
    const keys = t.arrayExpression(named.map((name) => t.stringLiteral(name)));
    const split = t.callExpression(t.identifier(SOLID_API.splitProps), [t.identifier(propsName), keys]);
    const pattern = t.arrayPattern([null, t.identifier(props.restName)]);
    body.unshiftContainer('body', t.variableDeclaration('const', [t.variableDeclarator(pattern, split)]));
  }
  return param;
}

export function portSolidComponent(input: ITsxComponentInput, apis: Set<ISolidApi>) {
  const { props, body, returned } = componentShape(input.fn);
  const declaredType = propsTypeOf(input.fn);
  const propsName = props.restName === PROPS ? input.fn.scope.generateUid(PROPS) : PROPS;
  const forwardedRef = (): Expression => t.memberExpression(t.identifier(propsName), t.identifier(REF));
  const { providers, isRefRead } = rewriteJsx(returned, input, props, forwardedRef);
  input.fn.scope.crawl();
  const children = (): Expression => t.memberExpression(t.identifier(propsName), t.identifier(CHILDREN));
  rewritePropReads(input.fn, props, { propsName, children });
  const signature = { props, propsName, declaredType, isRefRead };
  const param = rewriteSignature(input.fn, body, apis, signature);
  snapshotReads(input.fn, rewriteComponentHooks(body, input.rules));
  // A Provider takes an accessor, so the value its JSX computed is read through one
  for (const { value } of providers) {
    if (!t.isJSXExpressionContainer(value) || !t.isExpression(value.expression)) refuse('Provider without a value');
    value.expression = t.arrowFunctionExpression([], value.expression);
  }
  const component = t.arrowFunctionExpression([param], body.node);
  return { component, notes: props.refName === null ? [] : [SOLID_REF_NOTE] };
}
