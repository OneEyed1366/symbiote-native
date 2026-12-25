import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  Expression,
  FunctionDeclaration,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { REACT_API } from '../react-shapes.ts';
import { constDeclaration, firstArgument, hookNameOf } from './hook-rules.ts';
import type { IHookRules } from './hook-rules.ts';
import { rewriteComponentHooks } from './hooks.ts';
import { storeInputs } from './store-arguments.ts';
import { soleReturn } from './component.ts';

function storeCallback(
  argument: CallExpression['arguments'][number] | undefined,
  rules: IHookRules,
): Expression {
  if (
    t.isCallExpression(argument) &&
    hookNameOf(argument, rules) === REACT_API.useCallback
  )
    return firstArgument(argument, REACT_API.useCallback);
  if (
    t.isIdentifier(argument) ||
    t.isArrowFunctionExpression(argument) ||
    t.isFunctionExpression(argument)
  )
    return argument;
  return refuse('external store needs a callback');
}

function storeStatements(
  path: NodePath<Statement>,
  rules: IHookRules,
  react: Map<string, string>,
  deps: Expression[],
): Statement[] | null {
  const statement = path.node;
  if (
    !t.isVariableDeclaration(statement) ||
    statement.declarations.length !== 1
  )
    return null;
  const [{ id, init }] = statement.declarations;
  if (
    !t.isCallExpression(init) ||
    hookNameOf(init, rules) !== 'useSyncExternalStore'
  )
    return null;
  if (!t.isIdentifier(id))
    return refuse('external store snapshot destructured');
  const [subscribe, snapshot, server] = init.arguments;
  if (server) storeCallback(server, rules);
  const uid = (name: string) => path.scope.generateUidIdentifier(name);
  const read = uid('snapshot');
  const write = uid('setSnapshot');
  const refresh = uid('refresh');
  const stop = uid('unsubscribe');
  const state = uid('state');
  const effect = uid('effect');
  react.set(state.name, REACT_API.useState);
  react.set(effect.name, REACT_API.useEffect);
  const getter = () => t.callExpression(t.cloneNode(read), []);
  const previous = uid('previous');
  previous.typeAnnotation = t.tsTypeAnnotation(t.tsUnknownKeyword());
  const set = t.callExpression(write, [
    t.arrowFunctionExpression([previous], getter()),
  ]);
  const listen = t.callExpression(storeCallback(subscribe, rules), [refresh]);
  // Close the gap between reading in setup and subscribing on mount
  const run = t.arrowFunctionExpression(
    [],
    t.blockStatement([
      constDeclaration(refresh.name, t.arrowFunctionExpression([], set)),
      constDeclaration(stop.name, listen),
      t.expressionStatement(t.callExpression(t.cloneNode(refresh), [])),
      t.returnStatement(stop),
    ]),
  );
  return [
    constDeclaration(read.name, storeCallback(snapshot, rules)),
    t.variableDeclaration('const', [
      t.variableDeclarator(
        t.arrayPattern([id, t.cloneNode(write)]),
        t.callExpression(state, [getter()]),
      ),
    ]),
    t.expressionStatement(
      t.callExpression(effect, [run, t.arrayExpression(deps)]),
    ),
  ];
}

export function rewriteStoreFactory(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
): void {
  const last = fn.get('body').get('body').at(-1);
  if (!last?.isReturnStatement()) return;
  const hook = last.get('argument');
  if (!hook.isArrowFunctionExpression()) return;
  const body = hook.get('body');
  if (!body.isBlockStatement()) return;
  const react = new Map(rules.react);
  const deps = storeInputs(fn.node.id?.name ?? '', hook, react);
  let hasStore = false;
  for (const statement of body.get('body')) {
    const parts = storeStatements(statement, rules, react, deps);
    if (!parts) continue;
    statement.replaceWithMultiple(parts);
    hasStore = true;
  }
  if (!hasStore) return;
  rewriteComponentHooks(body, { ...rules, react });
  const result = soleReturn(body).node;
  if (!result.argument) return refuse('store hook without a result');
  const getter = t.arrowFunctionExpression([], result.argument);
  const declared = hook.node.returnType;
  if (t.isTSTypeAnnotation(declared)) {
    getter.returnType = t.cloneNode(declared);
    declared.typeAnnotation = rules.reactivity.derivedType(
      declared.typeAnnotation,
    );
  }
  result.argument = rules.reactivity.box(getter);
}
