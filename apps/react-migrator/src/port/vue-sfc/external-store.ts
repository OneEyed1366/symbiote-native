import type { NodePath, Scope } from '@babel/traverse';
import type {
  BlockStatement,
  CallExpression,
  Expression,
  FunctionDeclaration,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { REACT_API, unwrapCasts } from '../react-shapes.ts';
import { hasSetupHook } from './composable-hoist.ts';
import { constDeclaration, firstArgument, hookNameOf } from './hook-rules.ts';
import type { IHookRules } from './hook-rules.ts';
import { rewriteComponentHooks } from './hooks.ts';
import { storeInputs } from './store-arguments.ts';
import { soleReturn } from './component.ts';

function storeDeps(
  subscribe: CallExpression['arguments'][number] | undefined,
  scope: Scope,
  rules: IHookRules,
): Expression[] {
  const unwrapped = t.isNode(subscribe) ? unwrapCasts(subscribe) : undefined;
  let call = t.isCallExpression(unwrapped) ? unwrapped : undefined;
  if (!call && t.isIdentifier(unwrapped)) {
    const binding = scope.getBinding(unwrapped.name)?.path;
    const init = binding?.isVariableDeclarator() ? binding.node.init : null;
    if (init) {
      const inner = unwrapCasts(init);
      if (t.isCallExpression(inner)) call = inner;
    }
  }
  if (!call || hookNameOf(call, rules) !== REACT_API.useCallback) return [];
  const deps = call.arguments[1];
  if (!t.isArrayExpression(deps)) return [];
  return deps.elements.flatMap(el =>
    t.isExpression(el) ? [t.cloneNode(el)] : [],
  );
}

function nameReturnedStore(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
): void {
  const last = body.get('body').at(-1);
  if (!last?.isReturnStatement()) return;
  const call = last.node.argument;
  if (
    !t.isCallExpression(call) ||
    hookNameOf(call, rules) !== 'useSyncExternalStore'
  )
    return;
  const local = body.scope.generateUidIdentifier('useSyncExternalStore').name;
  last.insertBefore(constDeclaration(local, call));
  last.node.argument = t.identifier(local);
}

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

// Kept apart so `storeStatements` stays short
function storeEffect(
  scope: Scope,
  rules: IHookRules,
  ids: {
    effect: ReturnType<Scope['generateUidIdentifier']>;
    write: ReturnType<Scope['generateUidIdentifier']>;
    getter: () => CallExpression;
  },
  args: {
    subscribe: CallExpression['arguments'][number] | undefined;
    deps: Expression[];
  },
): Statement {
  const uid = (name: string) => scope.generateUidIdentifier(name);
  const refresh = uid('refresh');
  const stop = uid('unsubscribe');
  const previous = uid('previous');
  previous.typeAnnotation = t.tsTypeAnnotation(t.tsUnknownKeyword());
  const set = t.callExpression(ids.write, [
    t.arrowFunctionExpression([previous], ids.getter()),
  ]);
  const listen = t.callExpression(storeCallback(args.subscribe, rules), [
    refresh,
  ]);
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
  const effectDeps =
    args.deps.length > 0 ? args.deps : storeDeps(args.subscribe, scope, rules);
  return t.expressionStatement(
    t.callExpression(ids.effect, [run, t.arrayExpression(effectDeps)]),
  );
}

function storeStatements(
  path: NodePath<Statement>,
  {
    rules,
    react,
    deps,
    scope,
  }: {
    rules: IHookRules;
    react: Map<string, string>;
    deps: Expression[];
    scope: Scope;
  },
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
  const uid = (name: string) => scope.generateUidIdentifier(name);
  const read = uid('snapshot');
  const write = uid('setSnapshot');
  const state = uid('state');
  const effect = uid('effect');
  react.set(state.name, REACT_API.useState);
  react.set(effect.name, REACT_API.useEffect);
  const getter = () => t.callExpression(t.cloneNode(read), []);
  return [
    constDeclaration(read.name, storeCallback(snapshot, rules)),
    t.variableDeclaration('const', [
      t.variableDeclarator(
        t.arrayPattern([id, t.cloneNode(write)]),
        t.callExpression(state, [getter()]),
      ),
    ]),
    storeEffect(scope, rules, { effect, write, getter }, { subscribe, deps }),
  ];
}

export function rewriteStoreStatements(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
  react: Map<string, string>,
  deps: Expression[],
): boolean {
  let hasStore = false;
  for (const statement of body.get('body')) {
    const parts = storeStatements(statement, {
      rules,
      react,
      deps,
      scope: body.scope,
    });
    if (!parts) continue;
    statement.replaceWithMultiple(parts);
    hasStore = true;
  }
  return hasStore;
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
  nameReturnedStore(body, rules);
  const hasStore = rewriteStoreStatements(body, rules, react, deps);
  if (!hasStore && !hasSetupHook(body, rules)) return;
  rewriteComponentHooks(body, { ...rules, react });
  const result = soleReturn(body).node;
  if (!result.argument) return refuse('store hook without a result');
  const getter = t.arrowFunctionExpression([], result.argument);
  const declared = hook.node.returnType;
  const fnReturn = fn.node.returnType;
  const fnReturnType = t.isTSTypeAnnotation(fnReturn)
    ? fnReturn.typeAnnotation
    : undefined;
  const factoryReturn = t.isTSFunctionType(fnReturnType)
    ? fnReturnType.typeAnnotation
    : undefined;
  if (t.isTSTypeAnnotation(declared)) {
    getter.returnType = t.cloneNode(declared);
    declared.typeAnnotation = rules.reactivity.derivedType(
      declared.typeAnnotation,
    );
  }
  if (t.isTSTypeAnnotation(factoryReturn)) {
    getter.returnType ??= t.cloneNode(factoryReturn);
    factoryReturn.typeAnnotation = rules.reactivity.derivedType(
      factoryReturn.typeAnnotation,
    );
  }
  result.argument = rules.reactivity.box(getter);
}
