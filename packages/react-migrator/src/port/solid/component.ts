// One React function component as a Solid component: the body runs once, the JSX stays reactive
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  CallExpression,
  Expression,
  Identifier,
  Function as IFunction,
  JSXAttribute,
  ReturnStatement,
  TSType,
  TSTypeAnnotation,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { snapshotReads } from '../pair-reactivity.ts';
import { PROPS } from '../react-shapes.ts';
import { hostNodeType, refPropsType } from '../react-types.ts';
import { unmergeRefs } from '../vue-sfc/merged-refs.ts';
import {
  boundName,
  componentShape,
  propsTypeOf,
} from '../vue-sfc/component.ts';
import type { IProps } from '../vue-sfc/component.ts';
import {
  PORT_RUNTIME,
  effectArguments,
  rewriteComponentHooks,
} from '../vue-sfc/hooks.ts';
import {
  carryLocalRef,
  localRefNames,
  typeHostRefs,
} from '../vue-sfc/host-refs.ts';
import { declareHandle } from '../vue-sfc/imperative-handle.ts';
import {
  TAG_KIND,
  isHostTag,
  isRefAttribute,
  spreadsName,
} from '../vue-sfc/template.ts';
import {
  dropForwardedRef,
  rewritePropReads,
  withViewChoices,
} from '../vue-tsx/component.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';
import { keepFollowed, rewriteSolidElement } from './jsx-element.ts';
import { SOLID_API, solidRefType } from './reactivity.ts';
import type { ISolidApi } from './reactivity.ts';

const CHILDREN = 'children';
const REF = 'ref';
const HOST_MODULE = '@symbiote-native/solid';
export const SOLID_REF_NOTE = 'the forwarded ref is the `ref` prop';

// A rest spread on the same element carries the caller's `ref`, else it is read off the props
function forwardRefAttribute(
  path: NodePath<JSXAttribute>,
  props: IProps,
  forwarded: () => Expression,
) {
  const element = path.parentPath.parentPath?.node;
  const isCarried =
    t.isJSXElement(element) && spreadsName(element, props.restName);
  const { value } = path.node;
  const ref = t.isJSXExpressionContainer(value) ? value.expression : null;
  const isForwarded =
    isRefAttribute(path.node) &&
    t.isIdentifier(ref, { name: props.refName ?? undefined });
  if (isCarried || !isForwarded || props.refName === null) {
    dropForwardedRef(path, props.refName);
    return false;
  }
  path.node.value = t.jsxExpressionContainer(forwarded());
  return true;
}

function forwardNamedRef(
  path: NodePath<JSXAttribute>,
  input: ITsxComponentInput,
  props: IProps,
  refs: IRefs,
): boolean {
  if (props.refName === null || isRefAttribute(path.node)) return false;
  const { value } = path.node;
  if (
    !t.isJSXExpressionContainer(value) ||
    !t.isIdentifier(value.expression, { name: props.refName })
  )
    return false;
  if (path.scope.getBinding(props.refName)?.scope !== input.fn.scope)
    return false;
  input.rules.runtime.add(PORT_RUNTIME.forwardHostRefProp);
  const call = t.callExpression(t.identifier(PORT_RUNTIME.forwardHostRefProp), [
    refs.forwarded(),
  ]);
  path.node.value = t.jsxExpressionContainer(call);
  return true;
}

function bindRefProp(
  path: NodePath<JSXAttribute>,
  input: ITsxComponentInput,
  props: IProps,
): boolean {
  if (!isRefAttribute(path.node)) return false;
  const { value } = path.node;
  if (!t.isJSXExpressionContainer(value) || !t.isIdentifier(value.expression))
    return false;
  const ref = value.expression;
  if (path.scope.getBinding(ref.name)?.scope !== input.fn.scope) return false;
  if (
    !props.kept.some(
      property =>
        t.isObjectProperty(property) && boundName(property) === ref.name,
    )
  )
    return false;
  const opening = path.parentPath.node;
  if (!t.isJSXOpeningElement(opening)) return false;
  const tag = input.tagOf(opening.name);
  if (tag.kind === TAG_KIND.provider || !isHostTag(tag)) return false;
  input.rules.runtime.add(PORT_RUNTIME.hostRefProp);
  const read = t.arrowFunctionExpression(
    [],
    t.logicalExpression(
      '??',
      ref,
      t.unaryExpression('void', t.numericLiteral(0)),
    ),
  );
  const bind = t.callExpression(t.identifier(PORT_RUNTIME.hostRefProp), [read]);
  path.node.value = t.jsxExpressionContainer(bind);
  return true;
}

type IRefs = {
  forwarded: () => Expression;
  local: ReadonlySet<string>;
  // The box that was merged with the forwarded ref, whose node the caller is handed too
  merged: string | null;
};

// Build the merged callback here so the traversal only tracks whether it reads `ref`
function forwardMergedRef(attribute: JSXAttribute, refs: IRefs): void {
  const { value } = attribute;
  const callback = t.isJSXExpressionContainer(value) ? value.expression : null;
  if (
    !t.isArrowFunctionExpression(callback) ||
    !t.isBlockStatement(callback.body)
  )
    return;
  const forward = t.optionalCallExpression(
    refs.forwarded(),
    [t.identifier('node')],
    true,
  );
  callback.body.body.push(t.expressionStatement(forward));
}

// Solid has no attribute fallthrough, so rest props stay a spread
function rewriteJsx(
  returned: NodePath<ReturnStatement>,
  input: ITsxComponentInput,
  props: IProps,
  refs: IRefs,
) {
  const providers: JSXAttribute[] = [];
  let isRefRead = false;
  // The whole body: a helper or a local holds markup too
  returned.parentPath.traverse({
    JSXElement: {
      exit: ({ node }) => rewriteSolidElement(node, input, providers),
    },
    JSXAttribute: path => {
      const adapter = input.rules.reactivity.hostAdapter;
      const { value } = path.node;
      const held = t.isJSXExpressionContainer(value) ? value.expression : null;
      const isShared = t.isIdentifier(held, { name: refs.merged ?? '' });
      if (carryLocalRef(path, refs.local, input.tagOf, { adapter })) {
        if (!isShared) return;
        forwardMergedRef(path.node, refs);
        isRefRead = true;
        return;
      }
      if (bindRefProp(path, input, props)) return;
      if (
        forwardNamedRef(path, input, props, refs) ||
        forwardRefAttribute(path, props, refs.forwarded)
      )
        isRefRead = true;
    },
  });
  return { providers, isRefRead };
}

type ISignature = {
  props: IProps;
  propsName: string;
  declaredType: TSTypeAnnotation | null;
  isRefRead: boolean;
  // What a `ref` callback is handed, null where the prop is Solid's own `Ref`
  callbackTakes: TSType | null;
  hasParams: boolean;
};

// React keeps `ref` out of the props type, so a port that reads `props.ref` has to declare it:
// as a callback for what is handed out, else as Solid's `Ref` of the host node
function withRefMember(parts: ISignature): TSTypeAnnotation {
  const { declaredType, callbackTakes } = parts;
  let refType: TSType;
  if (callbackTakes === null) {
    refType = solidRefType(hostNodeType(HOST_MODULE));
  } else {
    const taken = t.identifier('handle');
    taken.typeAnnotation = t.tsTypeAnnotation(callbackTakes);
    refType = t.tsFunctionType(
      null,
      [taken],
      t.tsTypeAnnotation(t.tsVoidKeyword()),
    );
  }
  const own = refPropsType(refType);
  const widened =
    declaredType === null
      ? own
      : t.tsIntersectionType([declaredType.typeAnnotation, own]);
  return t.tsTypeAnnotation(widened);
}

// Kept apart so the component port reads as its steps: this one builds the `props` signature
function rewriteSignature(
  fn: NodePath<IFunction>,
  body: NodePath<BlockStatement>,
  apis: Set<ISolidApi>,
  parts: ISignature,
) {
  const { props, propsName, declaredType, callbackTakes } = parts;
  // A handle goes out through `props.ref` just as a forwarded ref is read off it
  const isRefRead = parts.isRefRead || callbackTakes !== null;
  // The destructured names leave with the pattern, so the rest can take its own name again
  const param = t.identifier(propsName);
  param.typeAnnotation = declaredType;
  if (isRefRead && (declaredType !== null || callbackTakes !== null)) {
    param.typeAnnotation = withRefMember(parts);
  }
  fn.node.params = [param];
  fn.scope.crawl();
  // A ref read off the props is named too, or the element spreading the rest would take it again
  const named = [
    ...props.names,
    ...(props.childrenName === null ? [] : [CHILDREN]),
    ...(isRefRead ? [REF] : []),
  ];
  // The rest of a React rest spread, with the children in it unless the pattern named them
  if (props.restName !== null) {
    apis.add(SOLID_API.splitProps);
    const keys = t.arrayExpression(named.map(name => t.stringLiteral(name)));
    const split = t.callExpression(t.identifier(SOLID_API.splitProps), [
      t.identifier(propsName),
      keys,
    ]);
    const pattern = t.arrayPattern([null, t.identifier(props.restName)]);
    body.unshiftContainer(
      'body',
      t.variableDeclaration('const', [t.variableDeclarator(pattern, split)]),
    );
  }
  return parts.hasParams ? [param] : [];
}

// The factory reads the committed host ref. Cleanup clears the callback that received it
function attachedHandleEffect(
  factory: Expression,
  call: CallExpression,
  publish: Identifier,
  ref: Expression,
) {
  const receiver = t.variableDeclaration('const', [
    t.variableDeclarator(publish, ref),
  ]);
  const hasNoReceiver = t.ifStatement(
    t.unaryExpression('!', t.cloneNode(publish)),
    t.returnStatement(),
  );
  const given = t.callExpression(t.cloneNode(publish), [
    t.callExpression(factory, []),
  ]);
  const clear = t.arrowFunctionExpression(
    [],
    t.callExpression(t.cloneNode(publish), [t.nullLiteral()]),
  );
  const run = t.arrowFunctionExpression(
    [],
    t.blockStatement([
      receiver,
      hasNoReceiver,
      t.expressionStatement(given),
      t.returnStatement(clear),
    ]),
  );
  const deps = call.arguments.slice(2, 3);
  const effect = t.callExpression(t.identifier(PORT_RUNTIME.effect), [
    run,
    ...deps,
  ]);
  const [, getters] = effectArguments(effect);
  if (getters !== undefined) {
    const refGetter = t.arrowFunctionExpression([], t.cloneNode(ref));
    effect.arguments = t.isArrayExpression(getters)
      ? [run, t.arrayExpression([refGetter, ...getters.elements])]
      : [run, t.arrayExpression([refGetter, t.spreadElement(getters)])];
  }
  return t.expressionStatement(effect);
}

export function portSolidComponent(
  site: ITsxComponentInput,
  apis: Set<ISolidApi>,
) {
  const input = withViewChoices(site);
  const { fn } = input;
  const { props, body, returned } = componentShape(fn);
  const propsName =
    props.restName === PROPS ? fn.scope.generateUid(PROPS) : PROPS;
  const forwardedRef = (): Expression =>
    t.memberExpression(t.identifier(propsName), t.identifier(REF));
  const handle = declareHandle(fn, body, props, {
    rules: input.rules,
    handOut: ({ name }) => [
      t.expressionStatement(
        t.optionalCallExpression(forwardedRef(), [t.identifier(name)], true),
      ),
    ],
    handOutFactory(factory, call) {
      input.rules.runtime.add(PORT_RUNTIME.effect);
      const publish = body.scope.generateUidIdentifier('publishHandle');
      return [attachedHandleEffect(factory, call, publish, forwardedRef())];
    },
  });
  const merged = unmergeRefs({ body, props }, input.rules);
  typeHostRefs(body, returned, input);
  const refs = {
    forwarded: forwardedRef,
    local: localRefNames(body, input.rules),
    merged,
  };
  const { providers, isRefRead } = rewriteJsx(returned, input, props, refs);
  fn.scope.crawl();
  const children = (): Expression =>
    t.memberExpression(t.identifier(propsName), t.identifier(CHILDREN));
  rewritePropReads(fn, props, { propsName, children });
  const handleType =
    handle === null ? null : (handle.type ?? t.tsUnknownKeyword());
  const callbackTakes =
    handleType ?? (merged === null ? null : hostNodeType(HOST_MODULE));
  const parts = {
    props,
    propsName,
    declaredType: propsTypeOf(fn),
    isRefRead,
    callbackTakes,
    hasParams: fn.node.params.length > 0,
  };
  const params = rewriteSignature(fn, body, apis, parts);
  snapshotReads(fn, rewriteComponentHooks(body, input.rules));
  keepFollowed(providers, returned.node);
  const component = t.arrowFunctionExpression(params, body.node);
  return { component, notes: props.refName === null ? [] : [SOLID_REF_NOTE] };
}
