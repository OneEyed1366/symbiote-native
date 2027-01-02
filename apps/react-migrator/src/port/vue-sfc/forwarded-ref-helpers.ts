// Shared helpers for forwarded-ref boxing and handle generation across Vue and Angular
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  JSXAttribute,
  ReturnStatement,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { hostNodeType } from '../react-types.ts';
import type { IForwardingSite } from './callback-forwarding.ts';
import type { IHandle, IHandleTarget } from './imperative-handle.ts';
import { NODE_METHODS } from './mounted-handle.ts';
import { exposedHost } from './nested-forward-combined.ts';
import { TAG_KIND, isRefAttribute, soleChild } from './template.ts';
import type { ITemplateHost } from './template.ts';

type ITagOf = ITemplateHost['tagOf'];

// What the caller of the component is given, and the boxes the elements now fill
export type IReached = { handle: IHandle | null; boxes: string[] };

export const NOTHING_REACHED: IReached = { handle: null, boxes: [] };

export function refAttributes(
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
export function isBelowRoot(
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
export function declareBox(
  site: IForwardingSite,
  elements: NodePath<JSXAttribute>[],
  rules: IHandleTarget['rules'],
): string {
  const box = freeName(site.body, 'forwardedNode');
  const host = hostNodeType(rules.reactivity.hostAdapter);
  const held = t.identifier(box);
  const current = t.tsPropertySignature(
    t.identifier('current'),
    t.tsTypeAnnotation(t.tsUnionType([t.cloneNode(host), t.tsNullKeyword()])),
  );
  held.typeAnnotation = t.tsTypeAnnotation(t.tsTypeLiteral([current]));
  const empty = t.objectExpression([
    t.objectProperty(t.identifier('current'), t.nullLiteral()),
  ]);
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
export function declareNodeHandle(
  site: IForwardingSite,
  box: string,
  target: IHandleTarget,
): IReached {
  const host = hostNodeType(target.rules.reactivity.hostAdapter);
  const methods = NODE_METHODS.map(method => methodOn(box, method, host));
  const element = exposedHost(box);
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
        t.objectExpression([element, ...methods]),
      ),
    ]),
    ...target.handOut(handle),
  ]);
  site.props.refName = null;
  return { handle, boxes: [box] };
}
