// A ref a Vue component forwards: `$el` reaches the root, anything below is handed out as methods
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Function as IFunction,
  JSXAttribute,
  ReturnStatement,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { hostNodeType } from '../react-types.ts';
import { localRefNames, lowerChildRefs } from './host-refs.ts';
import { declareHandle } from './imperative-handle.ts';
import type { IHandle, IHandleTarget } from './imperative-handle.ts';
import { unmergeRefs } from './merged-refs.ts';
import { NODE_METHODS } from './mounted-handle.ts';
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

// The component's parts the rule reads, and the one it clears once the ref is dealt with
type IForwardingSite = {
  body: NodePath<BlockStatement>;
  returned: NodePath<ReturnStatement>;
  props: { refName: string | null };
};

// What the caller of the component is given, and the boxes the elements now fill
type IReached = { handle: IHandle | null; boxes: string[] };

const NOTHING_REACHED: IReached = { handle: null, boxes: [] };

function refAttributes(
  returned: NodePath<ReturnStatement>,
): NodePath<JSXAttribute>[] {
  const found: NodePath<JSXAttribute>[] = [];
  returned.parentPath.traverse({
    JSXAttribute(path) {
      if (isRefAttribute(path.node)) found.push(path);
    },
  });
  return found;
}

// A Provider around one element renders nothing of its own, so it is passed over
function isBelowRoot(
  path: NodePath<JSXAttribute>,
  returned: NodePath<ReturnStatement>,
  tagOf: ITagOf,
): boolean {
  // The markup of a helper or a local is no root either
  const isOutside = !path.find(parent => parent.node === returned.node);
  const wrapper = path.parentPath.parentPath?.findParent(
    parent =>
      parent.isJSXFragment() ||
      (parent.isJSXElement() &&
        (tagOf(parent.node.openingElement.name).kind !== TAG_KIND.provider ||
          !t.isJSXElement(soleChild(parent.node)))),
  );
  return isOutside || Boolean(wrapper);
}

// `forwardedNode.current?.measure(...args)`, typed off the node's own method
function methodOn(
  box: string,
  method: (typeof NODE_METHODS)[number],
  host: TSType,
) {
  const args = t.restElement(t.identifier('args'));
  const member = t.tsIndexedAccessType(
    t.cloneNode(host),
    t.tsLiteralType(t.stringLiteral(method)),
  );
  const taken = t.tsTypeParameterInstantiation([member]);
  args.typeAnnotation = t.tsTypeAnnotation(
    t.tsTypeReference(t.identifier('Parameters'), taken),
  );
  const current = t.memberExpression(
    t.identifier(box),
    t.identifier('current'),
  );
  // `?.` before the method, a plain call after it
  const isComputed = false;
  const callee = t.optionalMemberExpression(
    current,
    t.identifier(method),
    isComputed,
    true,
  );
  const spread = [t.spreadElement(t.identifier('args'))];
  const call = t.optionalCallExpression(callee, spread, isComputed);
  return t.objectProperty(
    t.identifier(method),
    t.arrowFunctionExpression([args], call),
  );
}

const freeName = (body: NodePath<BlockStatement>, wanted: string): string =>
  body.scope.hasOwnBinding(wanted) ? body.scope.generateUid(wanted) : wanted;

// A box of the port's own, which the elements are pointed at
function declareBox(
  site: IForwardingSite,
  elements: NodePath<JSXAttribute>[],
  host: TSType,
): string {
  const box = freeName(site.body, 'forwardedNode');
  const held = t.identifier(box);
  const current = t.tsPropertySignature(
    t.identifier('current'),
    t.tsTypeAnnotation(t.tsUnionType([t.cloneNode(host), t.tsNullKeyword()])),
  );
  held.typeAnnotation = t.tsTypeAnnotation(t.tsTypeLiteral([current]));
  const empty = t.objectExpression([
    t.objectProperty(t.identifier('current'), t.nullLiteral()),
  ]);
  // First of all, as a helper may draw the element before the body reaches its end
  site.body.unshiftContainer(
    'body',
    t.variableDeclaration('const', [t.variableDeclarator(held, empty)]),
  );
  for (const element of elements) {
    element.node.value = t.jsxExpressionContainer(t.identifier(box));
  }
  return box;
}

// The methods over the box, handed to the caller in place of the forwarded ref
function declareNodeHandle(
  site: IForwardingSite,
  box: string,
  target: IHandleTarget,
): IReached {
  const host = hostNodeType(target.rules.reactivity.hostAdapter);
  const methods = NODE_METHODS.map(method => methodOn(box, method, host));
  const handle = {
    name: freeName(site.body, 'handle'),
    keys: [...NODE_METHODS],
    named: new Map<string, string>(),
    type: null,
  };
  site.returned.insertBefore([
    t.variableDeclaration('const', [
      t.variableDeclarator(
        t.identifier(handle.name),
        t.objectExpression(methods),
      ),
    ]),
    ...target.handOut(handle),
  ]);
  site.props.refName = null;
  return { handle, boxes: [box] };
}

// A ref below the root on a host element is handed out as methods, on anything else it is refused
function reachForwardedRef(
  site: IForwardingSite,
  tagOf: ITagOf,
  target: IHandleTarget,
  // The component's own box, where it was merged with the forwarded ref
  own: string | null,
): IReached {
  const { refName } = site.props;
  if (refName === null) return NOTHING_REACHED;
  const all = refAttributes(site.returned);
  if (!all.some(path => isBelowRoot(path, site.returned, tagOf)))
    return NOTHING_REACHED;
  const forwarded = all.filter(path => {
    const element = path.parentPath.parentPath?.node;
    return (
      t.isJSXElement(element) &&
      hasForwardedRef(element, own ?? refName) &&
      isHostTag(tagOf(element.openingElement.name))
    );
  });
  if (forwarded.length !== all.length)
    return refuse('a forwarded ref below the root: no rule yet');
  const host = hostNodeType(target.rules.reactivity.hostAdapter);
  return declareNodeHandle(
    site,
    own ?? declareBox(site, forwarded, host),
    target,
  );
}

type IRefsInput = {
  fn: NodePath<IFunction>;
  rules: IHandleTarget['rules'];
  tagOf: ITagOf;
};

// `isRefRootOnly` marks Vue, whose caller reaches by itself no node but the root's
type IRefsTarget = Pick<IHandleTarget, 'handOut' | 'usesDerivedExports'> & {
  isRefRootOnly?: boolean;
};

function rootHostRef(
  returned: NodePath<ReturnStatement>,
  tagOf: ITagOf,
): string | null {
  const root = returned.node.argument;
  if (!t.isJSXElement(root)) return null;
  const tag = tagOf(root.openingElement.name);
  if (tag.kind === TAG_KIND.provider || !isHostTag(tag)) return null;
  return refNameOf(root);
}

// The refs first: a handle takes the forwarded one, and the rest are boxes the elements fill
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
    attachedRoot,
    usesDerivedExports: how.usesDerivedExports,
  };
  const declared = declareHandle(input.fn, site.body, site.props, target);
  const merged = unmergeRefs(site, input.rules);
  const reached = how.isRefRootOnly
    ? reachForwardedRef(site, input.tagOf, target, merged)
    : NOTHING_REACHED;
  if (how.isRefRootOnly) lowerChildRefs(site.body, input.rules, input.tagOf);
  const boxes = new Set([
    ...localRefNames(site.body, input.rules),
    ...reached.boxes,
  ]);
  return {
    handle: declared ?? reached.handle,
    boxes,
    merged: how.isRefRootOnly ? null : merged,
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
