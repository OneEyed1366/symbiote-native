// A ref a Vue component forwards: `$el` reaches the root, anything below is handed out as methods
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Function as IFunction,
  JSXAttribute,
  Node,
  ReturnStatement,
  TSType,
} from '@babel/types';
import { babelTypes as t, someNode } from '../../source-graph.ts';
import { REACT_API, unwrapCasts } from '../react-shapes.ts';
import { refuse } from '../ledger.ts';
import { hostNodeType } from '../react-types.ts';
import { hookNameOf } from './hooks.ts';
import { isHandlelessHookRef, lowerVueComponentRefs } from './component-ref.ts';
import {
  declaredRefNames,
  localRefNames,
  lowerChildRefs,
} from './host-refs.ts';
import {
  exposeCallbackMethod,
  takeCallbackForwarding,
} from './callback-forwarding.ts';
import type { IForwardingSite } from './callback-forwarding.ts';
import { declareHandle } from './imperative-handle.ts';
import type { IHandle, IHandleTarget } from './imperative-handle.ts';
import { unmergeRefs } from './merged-refs.ts';
import { unmergeMemoizedRef } from './memoized-combined-ref.ts';
import {
  applyCombinedAnimatedRef,
  declareTemplateRefBox,
  exposedHost,
  resolveSourceContext,
} from './nested-forward-combined.ts';
import type { ISourceContext } from './nested-forward-combined.ts';
import { NODE_METHODS } from './mounted-handle.ts';
import {
  NOTHING_REACHED,
  declareBox,
  declareNodeHandle,
  isBelowRoot,
  refAttributes,
} from './forwarded-ref-helpers.ts';
import type { IReached } from './forwarded-ref-helpers.ts';
import {
  TAG_KIND,
  hasForwardedRef,
  isHostTag,
  isRefAttribute,
  refNameOf,
  soleChild,
} from './template.ts';
import type { ITemplateHost } from './template.ts';

type ITagOf = ITemplateHost['tagOf'];

function isTransparentRefWrapper(parent: Node, child: Node): boolean {
  const isCast =
    t.isTSAsExpression(parent) ||
    t.isTSSatisfiesExpression(parent) ||
    t.isTSTypeAssertion(parent);
  if (isCast) return parent.expression === child;
  const isAssertion =
    t.isTSNonNullExpression(parent) || t.isParenthesizedExpression(parent);
  if (isAssertion) return parent.expression === child;
  return (
    t.isLogicalExpression(parent, { operator: '??' }) &&
    parent.left === child &&
    t.isNullLiteral(parent.right)
  );
}

// React treats `ref ?? null` and TS casts on a JSX ref as the forwarded ref itself
export function normalizeForwardedRef(
  fn: NodePath<IFunction>,
  name: string | null,
): void {
  if (name === null) return;
  const binding = fn.scope.getOwnBinding(name);
  for (const read of binding?.referencePaths ?? []) {
    let top: NodePath = read;
    while (
      top.parentPath &&
      isTransparentRefWrapper(top.parentPath.node, top.node)
    ) {
      top = top.parentPath;
    }
    if (top === read) continue;
    const container = top.parentPath;
    if (!container?.isJSXExpressionContainer()) continue;
    const attribute = container.parentPath;
    if (attribute.isJSXAttribute() && isRefAttribute(attribute.node))
      top.replaceWith(t.identifier(name));
  }
}

// A TypeScript cast cannot make a component's ref a native one
function forwardedNativeRef(
  path: NodePath<JSXAttribute>,
  refName: string,
  tagOf: ITagOf,
): boolean {
  const element = path.parentPath.parentPath?.node;
  if (
    !t.isJSXElement(element) ||
    !isHostTag(tagOf(element.openingElement.name))
  )
    return false;
  const value = path.node.value;
  if (!t.isJSXExpressionContainer(value)) return false;
  const ref = unwrapCasts(value.expression);
  if (!t.isIdentifier(ref, { name: refName })) return false;
  value.expression = ref;
  return true;
}

// A component's own `useRef` or independent `useCallback` ref is not the forwarded ref
function isOtherLocalRef(
  path: NodePath<JSXAttribute>,
  forwardedName: string,
  refName: string,
  rules: IHandleTarget['rules'],
): boolean {
  const { value } = path.node;
  if (!t.isJSXExpressionContainer(value) || !t.isIdentifier(value.expression))
    return false;
  if (value.expression.name === forwardedName) return false;
  const declared = path.scope.getBinding(value.expression.name)?.path.node;
  const init = t.isVariableDeclarator(declared) ? declared.init : null;
  if (!t.isCallExpression(init)) return false;
  const hook = hookNameOf(init, rules);
  if (hook === REACT_API.useRef) return true;
  if (hook !== REACT_API.useCallback) return false;
  return !someNode(init, node => t.isIdentifier(node, { name: refName }));
}

function isForwardedComponentProp(
  path: NodePath<JSXAttribute>,
  site: IForwardingSite,
  tagOf: ITagOf,
): boolean {
  const element = path.parentPath.parentPath?.node;
  if (!t.isJSXElement(element) || !hasForwardedRef(element, site.props.refName))
    return false;
  const { name } = element.openingElement;
  if (!t.isJSXIdentifier(name) || isHostTag(tagOf(name))) return false;
  const fn = site.body.parentPath.node;
  if (!t.isFunction(fn)) return false;
  const declared = path.scope.getBinding(name.name)?.path.node;
  return declared === fn.params[0] || declared?.extra?.forwardsHost === true;
}

// Read `$el` on demand because Vue clears the template ref on detach
function reachComponentProp(
  site: IForwardingSite,
  path: NodePath<JSXAttribute>,
  target: IHandleTarget,
): IReached {
  const { key, box, statements } = declareTemplateRefBox(
    site.body,
    target.rules,
    'forwardedChild',
  );
  path.node.value = t.stringLiteral(key);
  site.returned.insertBefore(statements);
  return declareNodeHandle(site, box, target);
}

function fallbackBelowRoot(
  site: IForwardingSite,
  relevant: NodePath<JSXAttribute>[],
  target: IHandleTarget & IRefsTarget,
  isSoleUnmerged: boolean,
): IReached {
  const [sole] = relevant;
  const combined =
    isSoleUnmerged && sole !== undefined && target.isRefRootOnly
      ? applyCombinedAnimatedRef(site, sole, target.source, target.rules)
      : null;
  if (combined !== null) return declareNodeHandle(site, combined, target);
  return refuse('a forwarded ref below the root: no rule yet');
}

function reachForwardedRef(
  site: IForwardingSite,
  tagOf: ITagOf,
  target: IHandleTarget & IRefsTarget,
  // The component's own box, where it was merged with the forwarded ref
  own: string | null,
): IReached {
  const { refName } = site.props;
  if (refName === null) return NOTHING_REACHED;
  const forwardedName = own ?? refName;
  const relevant = refAttributes(site.returned).filter(
    path => !isOtherLocalRef(path, forwardedName, refName, target.rules),
  );
  if (!relevant.some(path => isBelowRoot(path, site.returned, tagOf)))
    return NOTHING_REACHED;
  const [sole] = relevant;
  const isSoleUnmerged = own === null && relevant.length === 1;
  const isComponentProp =
    isSoleUnmerged &&
    sole !== undefined &&
    isForwardedComponentProp(sole, site, tagOf);
  if (isComponentProp && target.isRefRootOnly)
    return reachComponentProp(site, sole, target);
  if (
    !isComponentProp &&
    !relevant.every(path => forwardedNativeRef(path, forwardedName, tagOf))
  )
    return fallbackBelowRoot(site, relevant, target, isSoleUnmerged);
  return declareNodeHandle(
    site,
    own ?? declareBox(site, relevant, target.rules),
    target,
  );
}

type IRefsInput = {
  fn: NodePath<IFunction>;
  rules: IHandleTarget['rules'];
  tagOf: ITagOf;
  source?: ISourceContext;
  file?: string;
  readFile?: ISourceContext['readFile'];
};

// `isRefRootOnly` marks Vue, whose caller reaches by itself no node but the root's
type IRefsTarget = Pick<IHandleTarget, 'handOut' | 'usesDerivedExports'> & {
  isRefRootOnly?: boolean;
  isChildrenSlot?: boolean;
  keepsRootRefProps?: boolean;
  source?: ISourceContext;
};

export function rootHostRef(
  returned: NodePath<ReturnStatement>,
  tagOf: ITagOf,
): string | null {
  const root = returned.node.argument;
  if (!t.isJSXElement(root)) return null;
  const tag = tagOf(root.openingElement.name);
  if (tag.kind === TAG_KIND.provider || !isHostTag(tag)) return null;
  return refNameOf(root);
}

// Vue already forwards the ref to the sole root, so drop prop copies like `innerRef={ref}`
function dropRootForwardedRefProps(site: IForwardingSite, keep: boolean): void {
  const { refName } = site.props;
  if (keep || refName === null) return;
  const root = site.returned.node.argument;
  if (!t.isJSXElement(root)) return;
  const { attributes } = root.openingElement;
  for (let index = attributes.length - 1; index >= 0; index -= 1) {
    const attribute = attributes[index];
    if (!t.isJSXAttribute(attribute) || !t.isJSXIdentifier(attribute.name))
      continue;
    if (isRefAttribute(attribute)) continue;
    if (!t.isJSXExpressionContainer(attribute.value)) continue;
    const value = unwrapCasts(attribute.value.expression);
    if (t.isIdentifier(value, { name: refName })) {
      attributes.splice(index, 1);
    }
  }
}

// The refs first: a handle takes the forwarded one, and the rest are boxes the elements fill
// Kept apart so `settleRefs` stays readable: root ref lowering is one step
function lowerRootRefs(context: {
  site: IForwardingSite;
  input: IRefsInput;
  how: IRefsTarget;
  target: IHandleTarget & IRefsTarget;
  merged: string | null;
}) {
  const { site, input, how, target } = context;
  const merged =
    context.merged ??
    unmergeMemoizedRef(
      site,
      input.rules,
      declaredRefNames(site.body, input.rules),
    );
  const reached = reachForwardedRef(site, input.tagOf, target, merged);
  dropRootForwardedRefProps(site, how.keepsRootRefProps === true);
  lowerChildRefs(site.body, input.rules, input.tagOf);
  if (how.isChildrenSlot) lowerVueComponentRefs(site, input.rules, input.tagOf);
  return { merged, reached };
}

export function settleRefs(
  site: IForwardingSite,
  input: IRefsInput,
  how: IRefsTarget,
) {
  const attachedRoot =
    how.isRefRootOnly || how.usesDerivedExports
      ? rootHostRef(site.returned, input.tagOf)
      : null;
  const target = {
    rules: input.rules,
    handOut: how.handOut,
    isRefRootOnly: how.isRefRootOnly,
    attachedRoot,
    usesDerivedExports: how.usesDerivedExports,
    source: resolveSourceContext(input, how),
  };
  const declared =
    declareHandle(input.fn, site.body, site.props, target) ??
    (how.isRefRootOnly ? exposeCallbackMethod(site, target) : null);
  const forwarding =
    !declared && how.usesDerivedExports
      ? takeCallbackForwarding(site, target)
      : null;
  let merged = unmergeRefs(site, input.rules);
  let reached = NOTHING_REACHED;
  if (how.isRefRootOnly) {
    ({ merged, reached } = lowerRootRefs({ site, input, how, target, merged }));
  }
  const skipsRef =
    how.isRefRootOnly && !how.isChildrenSlot
      ? (path: NodePath<JSXAttribute>, name: string) =>
          isHandlelessHookRef(path, name, input.tagOf)
      : undefined;
  const boxes = new Set([
    ...localRefNames(site.body, input.rules, skipsRef, input.tagOf),
    ...reached.boxes,
  ]);
  const shared = forwarding ? rootHostRef(site.returned, input.tagOf) : merged;
  return {
    handle: declared ?? reached.handle,
    boxes,
    merged: how.isRefRootOnly ? null : shared,
  };
}

// Angular hands out a handle for `useImperativeHandle` or a forwarded ref merged below the root
export function settleForwardedHandle(
  site: IForwardingSite,
  input: IRefsInput,
  target: IHandleTarget,
): IHandle | null {
  const attachedRoot = rootHostRef(site.returned, input.tagOf);
  const declared = declareHandle(input.fn, site.body, site.props, {
    ...target,
    attachedRoot,
  });
  if (declared !== null) return declared;
  return reachForwardedRef(
    site,
    input.tagOf,
    target,
    unmergeRefs(site, input.rules),
  ).handle;
}
