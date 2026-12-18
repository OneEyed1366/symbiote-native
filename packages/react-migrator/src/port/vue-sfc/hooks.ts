// React hooks rewritten to Vue reactivity: in a component's setup, and as a composable of their own
import type { NodePath, Scope } from '@babel/traverse';
import type {
  ArrayPattern,
  ArrowFunctionExpression,
  BlockStatement,
  CallExpression,
  Expression,
  Identifier,
  LVal,
  ObjectPattern,
  Statement,
  TSType,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { KEEP_TYPE_ARGUMENT } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { namesTypeParameter } from '../open-types.ts';
import {
  REACT_API,
  isFunctionValue,
  isHookName,
  reactCallName,
} from '../react-shapes.ts';
import type { IReactBindings } from '../react-shapes.ts';
import { replaceReference, snapshotElementReads } from './element-reads.ts';
import { readMemoDependencies } from './memo-deps.ts';
import { boxHookArguments, dropInlinedLocals } from './reactive-arguments.ts';
import { splitReducer } from './reducers.ts';
import { bareHookCalls } from './render-checks.ts';
import { PORT_RUNTIME } from './runtime-names.ts';
import type { IPortRuntime, IVueApi } from './runtime-names.ts';
import { splitStatePatterns } from './state-patterns.ts';
import { hookMembers, memoParts } from './taken-apart.ts';
import type { IMember } from './taken-apart.ts';

export { hookInputTypes } from './reactive-arguments.ts';
export {
  PORT_RUNTIME,
  VUE_API,
  VUE_RUNTIME,
  VUE_TYPE_APIS,
} from './runtime-names.ts';
export type { IPortRuntime, IVueApi } from './runtime-names.ts';

export type IStateParts = {
  pattern: ArrayPattern;
  value: string;
  setter: string | null;
  start: Expression[];
  // Its type names a type parameter, so a target cannot tell whether a value is a function
  isOpenType: boolean;
};
// `isReassigned`: the declaration the state lands in is written to, so it is a `let`
type IState = {
  id: LVal;
  init: Expression;
  setter: string | null;
  isReassigned?: boolean;
};

// How a target's reactivity spells what React hooks become
export type IReactivity = {
  // Reading what another scope handed over: a context, a custom hook's result
  read: (holder: Expression) => Expression;
  // A state or memo read where it is declared, also what its setter assigns to
  local: (holder: Expression) => Expression;
  state: (parts: IStateParts, call: CallExpression) => IState;
  derive: (getter: Expression) => Expression;
  // What a custom hook hands back, read by its caller through `read`
  box: (getter: ArrowFunctionExpression) => Expression;
  derivedType: (type: TSType) => TSType;
  // The type the target draws an element with, noted so the file imports it
  elementType: () => TSType;
  childType?: () => TSType;
  componentType?: (props: TSType) => TSType;
  hostRefType?: (host: TSType) => TSType;
  // The adapter package a ref on a host tag takes its `IHostInstance` type from
  hostAdapter: string;
  // What a derived value of the given type holds, the reverse of `derivedType`
  valueType: (derived: TSType) => TSType;
  // Whether the target's context bridge can build a `Context.Consumer` component
  hasContextConsumer: boolean;
  // Whether `children` stays a prop of the type, where the others take it as a slot
  isChildrenProp: boolean;
  // Whether `Children` and `cloneElement` of React have a runtime over the target's elements
  hasChildReads?: boolean;
  // Whether the children are read as the props of the components a class queries from its content
  hasChildRegistry?: boolean;
  // Whether `ReactElement<P>` stays `{ props: P }`, which the children's runtime reads and clones
  hasTypedElements?: boolean;
};

export type IHookRules = {
  react: IReactBindings;
  vueApis: Set<IVueApi>;
  runtime: Set<IPortRuntime>;
  reactivity: IReactivity;
};

type IRefSource = {
  declarator: NodePath<VariableDeclarator>;
  name: string;
  id: LVal;
  init: Expression;
  // null: nothing reactive, its reads stay as they are
  holder: 'local' | 'read' | null;
  setter: string | null;
  isReassigned?: boolean;
  // `const [a, b] = useX()` or `const { a } = useX()`: each name is read off the hook's result
  members?: IMember[];
};

// The members `createContextBridge` hands back, the ones a context port may name
export const BRIDGE_METHOD = {
  provide: 'provide',
  read: 'read',
  consumer: 'Consumer',
} as const;

const CURRENT = 'current';
const NEXT = 'next';
const READ = BRIDGE_METHOD.read;

export const constDeclaration = (name: string, init: Expression): Statement =>
  t.variableDeclaration('const', [
    t.variableDeclarator(t.identifier(name), init),
  ]);

// A custom hook is a `use*` call React does not own; its port hands back a ref
export function customHookName(
  call: CallExpression,
  rules: IHookRules,
): string | null {
  if (reactCallName(call, rules.react) !== null || !t.isIdentifier(call.callee))
    return null;
  const { name } = call.callee;
  // `useSlots` and the like are the framework's own, written by the port
  const isFrameworks = [...rules.vueApis].some(api => api === name);
  return isHookName(name) && !isFrameworks ? name : null;
}

export function hookNameOf(
  call: CallExpression,
  rules: IHookRules,
): string | null {
  const react = reactCallName(call, rules.react);
  if (react !== null) return isHookName(react) ? react : null;
  return customHookName(call, rules);
}

export function readContext(
  argument: CallExpression['arguments'][number] | undefined,
): Expression {
  if (!t.isIdentifier(argument))
    return refuse('useContext of something other than a name');
  return t.callExpression(t.memberExpression(argument, t.identifier(READ)), []);
}

function stateSource(
  declarator: NodePath<VariableDeclarator>,
  call: CallExpression,
  rules: IHookRules,
): IRefSource {
  const { id } = declarator.node;
  if (!t.isArrayPattern(id))
    return refuse('useState not destructured into [value, setter]');
  const [value, setter] = id.elements;
  if (!t.isIdentifier(value))
    return refuse('useState value that is not a plain name');
  const [initial] = call.arguments;
  if (initial !== undefined && !t.isExpression(initial))
    return refuse('useState spread argument');
  const start = isFunctionValue(initial)
    ? t.callExpression(initial, [])
    : initial;
  const setterName = t.isIdentifier(setter) ? setter.name : null;
  const isOpenType = namesTypeParameter(declarator, call.typeParameters);
  const parts = {
    pattern: id,
    value: value.name,
    setter: setterName,
    start: start ? [start] : [],
    isOpenType,
  };
  const state = rules.reactivity.state(parts, call);
  state.init.extra = { ...state.init.extra, [KEEP_TYPE_ARGUMENT]: true };
  return { declarator, name: value.name, ...state, holder: 'local' };
}

// A React ref is a plain box nothing tracks, so it stays one: `useRef<T>(x)` -> `{ current: x }`
function refBox(id: Identifier, call: CallExpression): Expression {
  const [initial] = call.arguments;
  const current = t.isExpression(initial) ? initial : t.identifier('undefined');
  const [typeArgument] = call.typeParameters?.params ?? [];
  if (typeArgument !== undefined) {
    const valueType = t.isNullLiteral(current)
      ? t.tsUnionType([typeArgument, t.tsNullKeyword()])
      : typeArgument;
    const member = t.tsPropertySignature(
      t.identifier(CURRENT),
      t.tsTypeAnnotation(valueType),
    );
    id.typeAnnotation = t.tsTypeAnnotation(t.tsTypeLiteral([member]));
  }
  return t.objectExpression([t.objectProperty(t.identifier(CURRENT), current)]);
}

export const EFFECT_HOOKS: ReadonlySet<string> = new Set([
  REACT_API.useEffect,
  REACT_API.useLayoutEffect,
]);

// The helper takes each dep as a getter, parsed apart so the walk over the statements stays flat
export function effectArguments(call: CallExpression): Expression[] {
  const [run, deps] = call.arguments;
  if (!t.isExpression(run)) return refuse('effect without a function argument');
  if (deps === undefined) return [run];
  if (!t.isExpression(deps))
    return refuse('effect deps that are no expression');
  if (!t.isArrayExpression(deps)) return [run, getterList(deps)];
  const getters = deps.elements.map(dep =>
    t.isExpression(dep)
      ? t.arrowFunctionExpression([], dep)
      : refuse('effect dep that is no expression'),
  );
  return [run, t.arrayExpression(getters)];
}

// A list handed in as a value holds what its caller read once, so each item is a constant getter
function getterList(deps: Expression): Expression {
  const dependency = t.identifier('dependency');
  const getter = t.arrowFunctionExpression(
    [dependency],
    t.arrowFunctionExpression([], dependency),
  );
  return t.callExpression(t.memberExpression(deps, t.identifier('map')), [
    getter,
  ]);
}

// `useEffect(run, deps)` and `useLayoutEffect` call `runEffect(run, [() => dep])`, a copied helper
function rewriteEffects(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
): void {
  for (const statement of body
    .get('body')
    .filter(each => each.isExpressionStatement())) {
    const call = statement.node.expression;
    const hook = t.isCallExpression(call)
      ? (hookNameOf(call, rules) ?? '')
      : '';
    if (!t.isCallExpression(call)) continue;
    // A memo nobody reads is called for what it does, once, which is how a setup runs it
    if (hook === REACT_API.useMemo) {
      statement
        .get('expression')
        .replaceWith(t.callExpression(firstArgument(call, hook), []));
      continue;
    }
    if (!EFFECT_HOOKS.has(hook)) continue;
    const args = effectArguments(call);
    statement
      .get('expression')
      .replaceWith(t.callExpression(t.identifier(PORT_RUNTIME.effect), args));
    rules.runtime.add(PORT_RUNTIME.effect);
  }
}

function firstArgument(call: CallExpression, hook: string): Expression {
  const [first] = call.arguments;
  return t.isExpression(first)
    ? first
    : refuse(`${hook} without a function argument`);
}

// A result taken apart by name is one value read over time, where the hook is one that makes it so
function takenApartSource(
  declarator: NodePath<VariableDeclarator>,
  pattern: ArrayPattern | ObjectPattern,
  init: CallExpression,
  rules: IHookRules,
): IRefSource {
  const hook = hookNameOf(init, rules) ?? '';
  const result = declarator.scope.generateUidIdentifier(hook);
  const source = { declarator, name: result.name, id: result, setter: null };
  if (hook === REACT_API.useMemo) {
    const { getter, members } = memoParts(pattern, firstArgument(init, hook));
    return {
      ...source,
      init: rules.reactivity.derive(getter),
      holder: 'local',
      members,
    };
  }
  if (customHookName(init, rules) === null)
    return refuse(`${hook} result destructured`);
  return {
    ...source,
    init,
    holder: 'read',
    members: hookMembers(pattern, hook),
  };
}

function hookSource(
  declarator: NodePath<VariableDeclarator>,
  rules: IHookRules,
): IRefSource | null {
  const { id, init } = declarator.node;
  if (!t.isCallExpression(init)) return null;
  const hook = hookNameOf(init, rules);
  if (hook === null) return null;
  if (hook === REACT_API.useState) return stateSource(declarator, init, rules);
  if (hook === REACT_API.useReducer) {
    // A reducer is a state, and the dispatch that folds an action into it is declared right after
    const { stateCall, dispatch } = splitReducer(declarator, init);
    const source = stateSource(declarator, stateCall, rules);
    declarator.parentPath.insertAfter(dispatch);
    return source;
  }
  if (t.isArrayPattern(id) || t.isObjectPattern(id)) {
    return takenApartSource(declarator, id, init, rules);
  }
  if (!t.isIdentifier(id)) return refuse(`${hook} result destructured`);
  const plain = { declarator, name: id.name, id, setter: null };
  if (hook === REACT_API.useMemo) {
    return {
      ...plain,
      init: rules.reactivity.derive(firstArgument(init, hook)),
      holder: 'local',
    };
  }
  if (hook === REACT_API.useCallback) {
    return { ...plain, init: firstArgument(init, hook), holder: null };
  }
  if (hook === REACT_API.useRef)
    return { ...plain, init: refBox(id, init), holder: null };
  if (hook === REACT_API.useContext) {
    return { ...plain, init: readContext(init.arguments[0]), holder: 'read' };
  }
  if (hook === REACT_API.useId) {
    rules.runtime.add(PORT_RUNTIME.id);
    const created = t.callExpression(t.identifier(PORT_RUNTIME.id), []);
    return { ...plain, init: created, holder: null };
  }
  if (customHookName(init, rules) !== null)
    return { ...plain, init, holder: 'read' };
  return refuse(`${hook} in a component: no rule yet`);
}

// One instance for the component's life, which a setup that runs once makes a plain const
function unwrapStableRef(
  declarator: NodePath<VariableDeclarator>,
  rules: IHookRules,
): void {
  const { id, init } = declarator.node;
  if (!t.isMemberExpression(init) || init.computed) return;
  if (!t.isIdentifier(init.property, { name: CURRENT })) return;
  const call = init.object;
  if (!t.isCallExpression(call) || hookNameOf(call, rules) !== REACT_API.useRef)
    return;
  const [initial] = call.arguments;
  declarator.node.init = t.isExpression(initial)
    ? initial
    : t.identifier('undefined');
  const [typeArgument] = call.typeParameters?.params ?? [];
  if (typeArgument !== undefined && t.isIdentifier(id)) {
    id.typeAnnotation = t.tsTypeAnnotation(typeArgument);
  }
}

function refSources(
  statement: NodePath<Statement>,
  rules: IHookRules,
): IRefSource[] {
  if (!statement.isVariableDeclaration()) return [];
  return statement.get('declarations').flatMap(declarator => {
    unwrapStableRef(declarator, rules);
    return hookSource(declarator, rules) ?? [];
  });
}

function refuseStrayHooks(
  body: NodePath<BlockStatement>,
  sources: IRefSource[],
  bare: NodePath<CallExpression>[],
  rules: IHookRules,
): void {
  const taken = sources.map(source => source.declarator.node.init);
  const placed = new Set([...taken, ...bare.map(call => call.node)]);
  body.traverse({
    CallExpression(path) {
      const hook = hookNameOf(path.node, rules);
      // A `use*` name the body itself declares is a value, such as a prop read as a signal
      const { callee } = path.node;
      const isOwn =
        t.isIdentifier(callee) &&
        path.scope.getBinding(callee.name)?.scope === body.scope;
      if (hook !== null && !isOwn && !placed.has(path.node)) {
        refuse(`${hook} outside a top-level declaration`);
      }
    },
  });
}

// Every read of `name` becomes `read()`; a shorthand `{ x }` becomes `{ x: read() }`
export function replaceReads(
  scope: Scope,
  name: string,
  read: () => Expression,
): void {
  const binding = scope.getBinding(name);
  if (binding === undefined) return;
  if (binding.constantViolations.length > 0) refuse(`${name} is reassigned`);
  // A tag name takes no expression
  if (binding.referencePaths.some(each => each.isJSXIdentifier()))
    refuse(`${name} is used as a JSX tag: no rule yet`);
  for (const reference of binding.referencePaths)
    replaceReference(reference, read());
}

// Calls of `setX` become assignments, a setter passed on returns the declaration of a function.
// Only Vue and Svelte, whose state is one writable holder, hand a setter here
function rewriteSetter(
  scope: Scope,
  state: string,
  setter: string,
  rules: IHookRules,
): Statement | null {
  const current = (): Expression => rules.reactivity.local(t.identifier(state));
  const assigned = (): LVal => {
    const holder = current();
    return t.isLVal(holder) ? holder : refuse(`${state} cannot be assigned`);
  };
  const references = scope.getBinding(setter)?.referencePaths ?? [];
  const calls = references.flatMap(reference => {
    const call = reference.parentPath;
    if (!call?.isCallExpression() || call.node.callee !== reference.node)
      return [];
    return call.node.arguments.length === 1 ? call : [];
  });
  if (calls.length < references.length) {
    const next = scope.generateUidIdentifier(NEXT);
    const write = t.expressionStatement(
      t.assignmentExpression('=', assigned(), next),
    );
    const helper = t.callExpression(t.identifier(PORT_RUNTIME.setter), [
      t.arrowFunctionExpression([], current()),
      t.arrowFunctionExpression([t.cloneNode(next)], t.blockStatement([write])),
    ]);
    rules.runtime.add(PORT_RUNTIME.setter);
    return constDeclaration(setter, helper);
  }
  const own = scope.getBinding(state);
  for (const call of calls) {
    // A callback parameter named like the state would take the write, so the parameter is renamed
    const inner = call.scope.getBinding(state);
    if (inner !== undefined && inner !== own) inner.scope.rename(state);
    const [next] = call.node.arguments;
    if (!t.isExpression(next)) return refuse(`${setter} spread argument`);
    // `setX(prev => next)` assigns the updater's result over the current value
    const value = isFunctionValue(next)
      ? t.callExpression(next, [current()])
      : next;
    call.replaceWith(t.assignmentExpression('=', assigned(), value));
  }
  return null;
}

// A custom hook that reads a parameter over time is handed a getter of the argument
function boxCustomHookArguments(
  body: NodePath<BlockStatement>,
  sources: IRefSource[],
  bare: NodePath<CallExpression>[],
  rules: IHookRules,
): void {
  const inlining = {
    inlined: new Set<NodePath>(),
    kept: new Set(sources.map(s => s.declarator.node)),
  };
  for (const call of [...sources.map(s => s.declarator.get('init')), ...bare]) {
    if (call.isCallExpression() && customHookName(call.node, rules) !== null) {
      boxHookArguments(call, body.scope, rules.reactivity.box, inlining);
    }
  }
  if (inlining.inlined.size > 0)
    dropInlinedLocals(body.scope, inlining.inlined);
}

// Each member is read off the hook's result. A template reads a top-level ref by its name, though,
// so where it reads by name each one is a memo of its own, handed back to be declared
function rewriteMembers(
  body: NodePath<BlockStatement>,
  { name, holder, members = [] }: IRefSource,
  reactivity: IReactivity,
  isReadByName: boolean,
): Statement[] {
  // A memo is declared right here, a custom hook's result is handed over
  const reading = holder === 'local' ? reactivity.local : reactivity.read;
  return members.flatMap(({ local, key }) => {
    const at = () => {
      const result = reading(t.identifier(name));
      const member = t.memberExpression(
        result,
        t.cloneNode(key),
        t.isNumericLiteral(key),
      );
      if (holder === 'read') member.extra = { hookResult: true };
      return member;
    };
    if (!isReadByName) {
      const binding = body.scope.getBinding(local);
      snapshotElementReads(binding, body.scope, at, () =>
        replaceReads(body.scope, local, at),
      );
      return [];
    }
    replaceReads(body.scope, local, () =>
      reactivity.local(t.identifier(local)),
    );
    body.scope.removeBinding(local);
    return [
      constDeclaration(
        local,
        reactivity.derive(t.arrowFunctionExpression([], at())),
      ),
    ];
  });
}

// Returns the names now read through the target's reactivity
export function rewriteComponentHooks(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
  { isReadByName }: { isReadByName: boolean } = { isReadByName: false },
): string[] {
  rewriteEffects(body, rules);
  splitStatePatterns(
    body,
    call => hookNameOf(call, rules) === REACT_API.useState,
  );
  body.traverse({
    CallExpression(call) {
      if (hookNameOf(call.node, rules) === REACT_API.useMemo)
        readMemoDependencies(call.node);
    },
  });
  body.scope.crawl();
  const sources = body
    .get('body')
    .flatMap(statement => refSources(statement, rules));
  const bare = bareHookCalls(
    body,
    call => customHookName(call, rules) !== null,
  );
  refuseStrayHooks(body, sources, bare, rules);
  // A dispatch declared above has references the first crawl did not see
  body.scope.crawl();
  const { reactivity } = rules;
  const reads: string[] = [];
  const memos = new Map<IRefSource, Statement[]>();
  for (const source of sources) {
    const { name, holder } = source;
    if (holder === null) continue;
    reads.push(name);
    replaceReads(body.scope, name, () =>
      reactivity[holder](t.identifier(name)),
    );
    memos.set(source, rewriteMembers(body, source, reactivity, isReadByName));
  }
  // A second walk: `setA(b)` drops the call that holds `b`, so every read is rewritten first
  for (const source of sources) {
    const { declarator, name, id, init, setter, isReassigned } = source;
    const passed =
      setter === null ? null : rewriteSetter(body.scope, name, setter, rules);
    declarator.node.id = id;
    declarator.node.init = init;
    const declaration = declarator.parentPath.node;
    if (isReassigned && t.isVariableDeclaration(declaration))
      declaration.kind = 'let';
    const after = [
      ...(memos.get(source) ?? []),
      ...(passed === null ? [] : [passed]),
    ];
    declarator.parentPath.insertAfter(after);
  }
  boxCustomHookArguments(body, sources, bare, rules);
  return reads;
}
