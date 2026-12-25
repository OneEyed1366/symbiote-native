import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Node,
  ReturnStatement,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { REACT_API, isFunctionValue, unwrapCasts } from '../react-shapes.ts';
import { hookNameOf } from './hooks.ts';
import type { IHandle, IHandleTarget } from './imperative-handle.ts';

export type IForwardingSite = {
  body: NodePath<BlockStatement>;
  returned: NodePath<ReturnStatement>;
  props: { refName: string | null };
};

function soleExpression(statement: Statement) {
  const single =
    t.isBlockStatement(statement) && statement.body.length === 1
      ? statement.body[0]
      : statement;
  return t.isExpressionStatement(single) ? single.expression : null;
}

function isName(value: Node | undefined, name: string) {
  return value !== undefined && t.isIdentifier(unwrapCasts(value), { name });
}

function memberWrite(statement: Statement, object: string) {
  const write = soleExpression(statement);
  if (!t.isAssignmentExpression(write, { operator: '=' })) return null;
  const { left, right } = write;
  if (!t.isMemberExpression(left, { computed: false })) return null;
  if (!isName(left.object, object) || !t.isIdentifier(left.property))
    return null;
  return { key: left.property.name, right };
}

function forwardedNode(statement: Statement, ref: string, node: string) {
  if (!t.isIfStatement(statement)) return null;
  const { test } = statement;
  const checksFunction =
    t.isBinaryExpression(test, { operator: '===' }) &&
    t.isUnaryExpression(test.left, { operator: 'typeof' }) &&
    isName(test.left.argument, ref) &&
    t.isStringLiteral(test.right, { value: 'function' });
  if (!checksFunction) return null;
  const call = soleExpression(statement.consequent);
  if (!t.isCallExpression(call) || !isName(call.callee, ref)) return null;
  if (call.arguments.length !== 1) return null;
  const [argument] = call.arguments;
  if (!t.isExpression(argument) || !isName(argument, node)) return null;
  return argument;
}

type ICallbackTarget = Pick<IHandleTarget, 'rules' | 'attachedRoot'>;

// Keep the attached method check here so forwarding checks stay separate
function rootCallback(site: IForwardingSite, target: ICallbackTarget) {
  const { attachedRoot, rules } = target;
  if (!attachedRoot) return null;
  const declared = site.body.scope.getBinding(attachedRoot)?.path.node;
  const init = t.isVariableDeclarator(declared) ? declared.init : null;
  if (
    !t.isCallExpression(init) ||
    hookNameOf(init, rules) !== REACT_API.useCallback
  )
    return null;
  const [callback] = init.arguments;
  if (!isFunctionValue(callback) || !t.isBlockStatement(callback.body))
    return null;
  const [node] = callback.params;
  if (!t.isIdentifier(node)) return null;
  const statements = callback.body.body;
  const attach = statements.at(-2);
  if (
    !t.isIfStatement(attach) ||
    attach.alternate ||
    !isName(attach.test, node.name)
  )
    return null;
  const method = memberWrite(attach.consequent, node.name);
  if (!method || !t.isIdentifier(method.right)) return null;
  const value = method.right.name;
  if (!site.body.scope.hasBinding(value))
    return refuse('callback ref method is local to the callback');
  return { node: node.name, statements, key: method.key, value };
}

export function takeCallbackForwarding(
  site: IForwardingSite,
  target: ICallbackTarget,
) {
  const ref = site.props.refName;
  if (!ref) return null;
  const callback = rootCallback(site, target);
  if (!callback) return null;
  const { node, statements, key, value } = callback;
  const forward = statements.at(-1);
  const argument = forward && forwardedNode(forward, ref, node);
  if (!argument || !t.isIfStatement(forward)) return null;
  const { alternate } = forward;
  if (
    !t.isIfStatement(alternate) ||
    alternate.alternate ||
    !isName(alternate.test, ref)
  )
    return null;
  const write = memberWrite(alternate.consequent, ref);
  if (write?.key !== 'current' || !isName(write.right, node)) return null;
  statements.pop();
  return { key, value, statements, argument };
}

// Vue owns the parent's ref. The committed callback still decorates the same `$el`
export function exposeCallbackMethod(
  site: IForwardingSite,
  target: IHandleTarget,
): IHandle | null {
  const forwarding = takeCallbackForwarding(site, target);
  if (!forwarding) return null;
  const { key, value } = forwarding;
  const name = site.body.scope.generateUid('handle');
  const handle = {
    name,
    keys: [key],
    named: new Map([[key, value]]),
    type: null,
  };
  const exposed = t.objectExpression([
    t.objectProperty(t.identifier(key), t.identifier(value)),
  ]);
  site.returned.insertBefore([
    t.variableDeclaration('const', [
      t.variableDeclarator(t.identifier(name), exposed),
    ]),
    ...target.handOut(handle),
  ]);
  site.props.refName = null;
  return handle;
}
