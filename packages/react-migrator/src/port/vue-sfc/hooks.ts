// React hooks rewritten to Vue reactivity: in a component's setup, and as a composable of their own
import type { NodePath, Scope } from '@babel/traverse';
import type {
  ArrayPattern,
  ArrowFunctionExpression,
  BlockStatement,
  CallExpression,
  Expression,
  FunctionDeclaration,
  Identifier,
  LVal,
  Statement,
  TSType,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { apiCall } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import {
  REACT_API,
  isFunctionValue,
  isHookName,
  reactCallName,
  unwrapCasts,
} from '../react-shapes.ts';
import type { IReactBindings } from '../react-shapes.ts';

export const VUE_API = {
  shallowRef: 'shallowRef',
  computed: 'computed',
  computedRef: 'ComputedRef',
  defineComponent: 'defineComponent',
  h: 'h',
  component: 'Component',
} as const;
export type IVueApi = (typeof VUE_API)[keyof typeof VUE_API];
export const VUE_TYPE_APIS: ReadonlySet<IVueApi> = new Set([VUE_API.computedRef, VUE_API.component]);

// Helpers a port copies next to itself, keyed by the name its code calls
export const PORT_RUNTIME = {
  contextBridge: 'createContextBridge',
  effect: 'runEffect',
  nativeView: 'NativeView',
  mergeProps: 'mergeProps',
  createState: 'createState',
  portedElement: 'PortedElement',
} as const;
export type IPortRuntime = (typeof PORT_RUNTIME)[keyof typeof PORT_RUNTIME];

export type IStateParts = { pattern: ArrayPattern; value: string; setter: string | null; start: Expression[] };
// `isReassigned`: the declaration the state lands in is written to, so it is a `let`
type IState = { id: LVal; init: Expression; setter: string | null; isReassigned?: boolean };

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
  // Whether the target has the copied helper an effect is rewritten to
  hasEffectHelper: boolean;
  // Whether the target's context bridge can build a `Context.Consumer` component
  hasContextConsumer: boolean;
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
};

// The members `createContextBridge` hands back, the ones a context port may name
export const BRIDGE_METHOD = { provide: 'provide', read: 'read', consumer: 'Consumer' } as const;

const VALUE = 'value';
const CURRENT = 'current';
const READ = BRIDGE_METHOD.read;

const constDeclaration = (name: string, init: Expression): Statement =>
  t.variableDeclaration('const', [t.variableDeclarator(t.identifier(name), init)]);

// A state is one `shallowRef` written through `.value`; what derives from it is a `computed`
export function vueReactivity(apis: Set<IVueApi>): IReactivity {
  const computedOf = (getter: Expression): Expression => apiCall<IVueApi>(apis, VUE_API.computed, [getter]);
  const read = (holder: Expression): Expression => t.memberExpression(holder, t.identifier(VALUE));
  return {
    read,
    local: read,
    state: ({ value, setter, start }, call) => {
      const init = apiCall<IVueApi>(apis, VUE_API.shallowRef, start);
      init.typeParameters = call.typeParameters ?? null;
      return { id: t.identifier(value), init, setter };
    },
    derive: computedOf,
    box: computedOf,
    hasEffectHelper: true,
    hasContextConsumer: true,
    derivedType: (type) => {
      apis.add(VUE_API.computedRef);
      return t.tsTypeReference(t.identifier(VUE_API.computedRef), t.tsTypeParameterInstantiation([type]));
    },
  };
}

// A custom hook is a `use*` call React does not own; its port hands back a ref
function customHookName(call: CallExpression, rules: IHookRules): string | null {
  if (reactCallName(call, rules.react) !== null || !t.isIdentifier(call.callee)) return null;
  return isHookName(call.callee.name) ? call.callee.name : null;
}

function hookNameOf(call: CallExpression, rules: IHookRules): string | null {
  const react = reactCallName(call, rules.react);
  if (react !== null) return isHookName(react) ? react : null;
  return customHookName(call, rules);
}

function readContext(argument: CallExpression['arguments'][number] | undefined): Expression {
  if (!t.isIdentifier(argument)) return refuse('useContext of something other than a name');
  return t.callExpression(t.memberExpression(argument, t.identifier(READ)), []);
}

function stateSource(
  declarator: NodePath<VariableDeclarator>,
  call: CallExpression,
  rules: IHookRules,
): IRefSource {
  const { id } = declarator.node;
  if (!t.isArrayPattern(id)) return refuse('useState not destructured into [value, setter]');
  const [value, setter] = id.elements;
  if (!t.isIdentifier(value)) return refuse('useState value that is not a plain name');
  const [initial] = call.arguments;
  if (initial !== undefined && !t.isExpression(initial)) return refuse('useState spread argument');
  const start = isFunctionValue(initial) ? t.callExpression(initial, []) : initial;
  const setterName = t.isIdentifier(setter) ? setter.name : null;
  const parts = { pattern: id, value: value.name, setter: setterName, start: start ? [start] : [] };
  return { declarator, name: value.name, ...rules.reactivity.state(parts, call), holder: 'local' };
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
    const member = t.tsPropertySignature(t.identifier(CURRENT), t.tsTypeAnnotation(valueType));
    id.typeAnnotation = t.tsTypeAnnotation(t.tsTypeLiteral([member]));
  }
  return t.objectExpression([t.objectProperty(t.identifier(CURRENT), current)]);
}

const EFFECT_HOOKS: ReadonlySet<string> = new Set([REACT_API.useEffect, REACT_API.useLayoutEffect]);

// The helper takes each dep as a getter, parsed apart so the walk over the statements stays flat
function effectArguments(call: CallExpression): Expression[] {
  const [run, deps] = call.arguments;
  if (!t.isExpression(run)) return refuse('effect without a function argument');
  if (deps === undefined) return [run];
  if (!t.isArrayExpression(deps)) return refuse('effect deps that are not an array literal');
  const getters = deps.elements.map((dep) =>
    t.isExpression(dep) ? t.arrowFunctionExpression([], dep) : refuse('effect dep that is no expression'),
  );
  return [run, t.arrayExpression(getters)];
}

// `useEffect(run, deps)` and `useLayoutEffect` call `runEffect(run, [() => dep])`, a copied helper
function rewriteEffects(body: NodePath<BlockStatement>, rules: IHookRules): void {
  for (const statement of body.get('body').filter((each) => each.isExpressionStatement())) {
    const call = statement.node.expression;
    const hook = t.isCallExpression(call) ? (hookNameOf(call, rules) ?? '') : '';
    if (!t.isCallExpression(call) || !EFFECT_HOOKS.has(hook)) continue;
    if (!rules.reactivity.hasEffectHelper) return refuse(`${hook} has no helper on this target yet`);
    const args = effectArguments(call);
    statement.get('expression').replaceWith(t.callExpression(t.identifier(PORT_RUNTIME.effect), args));
    rules.runtime.add(PORT_RUNTIME.effect);
  }
}

function firstArgument(call: CallExpression, hook: string): Expression {
  const [first] = call.arguments;
  return t.isExpression(first) ? first : refuse(`${hook} without a function argument`);
}

function hookSource(declarator: NodePath<VariableDeclarator>, rules: IHookRules): IRefSource | null {
  const { id, init } = declarator.node;
  if (!t.isCallExpression(init)) return null;
  const hook = hookNameOf(init, rules);
  if (hook === null) return null;
  if (hook === REACT_API.useState) return stateSource(declarator, init, rules);
  if (!t.isIdentifier(id)) return refuse(`${hook} result destructured`);
  const plain = { declarator, name: id.name, id, setter: null };
  if (hook === REACT_API.useMemo) {
    return { ...plain, init: rules.reactivity.derive(firstArgument(init, hook)), holder: 'local' };
  }
  if (hook === REACT_API.useCallback) {
    return { ...plain, init: firstArgument(init, hook), holder: null };
  }
  if (hook === REACT_API.useRef) return { ...plain, init: refBox(id, init), holder: null };
  if (hook === REACT_API.useContext) {
    return { ...plain, init: readContext(init.arguments[0]), holder: 'read' };
  }
  if (customHookName(init, rules) !== null) return { ...plain, init, holder: 'read' };
  return refuse(`${hook} in a component: no rule yet`);
}

function refSources(statement: NodePath<Statement>, rules: IHookRules): IRefSource[] {
  if (!statement.isVariableDeclaration()) return [];
  return statement
    .get('declarations')
    .flatMap((declarator) => hookSource(declarator, rules) ?? []);
}

function refuseStrayHooks(
  body: NodePath<BlockStatement>,
  sources: IRefSource[],
  rules: IHookRules,
): void {
  const placed = new Set(sources.map((source) => source.declarator.node.init));
  body.traverse({
    CallExpression(path) {
      const hook = hookNameOf(path.node, rules);
      if (hook !== null && !placed.has(path.node)) {
        refuse(`${hook} outside a top-level declaration`);
      }
    },
  });
}

// Every read of `name` becomes `read()`; a shorthand `{ x }` becomes `{ x: read() }`
export function replaceReads(scope: Scope, name: string, read: () => Expression): void {
  const binding = scope.getBinding(name);
  if (binding === undefined) return;
  if (binding.constantViolations.length > 0) refuse(`${name} is reassigned`);
  // A tag name takes no expression
  if (binding.referencePaths.some((each) => each.isJSXIdentifier())) refuse(`${name} is used as a JSX tag: no rule yet`);
  for (const reference of binding.referencePaths) {
    const parent = reference.parentPath;
    const isShorthand =
      parent?.isObjectProperty() && parent.node.shorthand && parent.node.value === reference.node;
    if (isShorthand && parent?.isObjectProperty()) {
      parent.node.shorthand = false;
      parent.node.value = read();
      continue;
    }
    reference.replaceWith(read());
  }
}

// `setX(next)` assigns, `setX(prev => next)` assigns the updater's result over the current value
// Only a target whose state is one writable holder hands a setter here: Vue's and Svelte's
function rewriteSetter(scope: Scope, state: string, setter: string, reactivity: IReactivity): void {
  const current = (): Expression => reactivity.local(t.identifier(state));
  const assigned = (): LVal => {
    const holder = current();
    return t.isLVal(holder) ? holder : refuse(`${state} cannot be assigned`);
  };
  for (const reference of scope.getBinding(setter)?.referencePaths ?? []) {
    const call = reference.parentPath;
    const isOneArgumentCall =
      call?.isCallExpression() &&
      call.node.callee === reference.node &&
      call.node.arguments.length === 1;
    if (!isOneArgumentCall || !call?.isCallExpression()) {
      return refuse(`${setter} used other than as a one-argument call`);
    }
    const [next] = call.node.arguments;
    if (!t.isExpression(next)) return refuse(`${setter} spread argument`);
    const value = isFunctionValue(next) ? t.callExpression(next, [current()]) : next;
    call.replaceWith(t.assignmentExpression('=', assigned(), value));
  }
}

// Returns the names now read through the target's reactivity
export function rewriteComponentHooks(body: NodePath<BlockStatement>, rules: IHookRules): string[] {
  rewriteEffects(body, rules);
  body.scope.crawl();
  const sources = body.get('body').flatMap((statement) => refSources(statement, rules));
  refuseStrayHooks(body, sources, rules);
  const { reactivity } = rules;
  const reads: string[] = [];
  for (const { name, holder } of sources) {
    if (holder === null) continue;
    reads.push(name);
    replaceReads(body.scope, name, () => reactivity[holder](t.identifier(name)));
  }
  for (const { declarator, name, id, init, setter, isReassigned } of sources) {
    if (setter !== null) rewriteSetter(body.scope, name, setter, reactivity);
    declarator.node.id = id;
    declarator.node.init = init;
    const declaration = declarator.parentPath.node;
    if (isReassigned && t.isVariableDeclaration(declaration)) declaration.kind = 'let';
  }
  return reads;
}

type IHoist = { statements: Statement[]; reads: Map<string, string> };

function hoistRead(hoist: IHoist, context: Identifier, scope: Scope): Identifier {
  const known = hoist.reads.get(context.name);
  if (known !== undefined) return t.identifier(known);
  const local = scope.generateUidIdentifier(context.name).name;
  hoist.reads.set(context.name, local);
  hoist.statements.push(constDeclaration(local, readContext(context)));
  return t.identifier(local);
}

// `useContext(a ? A : B)` reads both contexts up front and picks one where the value is used
function contextValue(call: CallExpression, hoist: IHoist, scope: Scope, reactivity: IReactivity): Expression {
  const [first] = call.arguments;
  const argument = first === undefined ? first : unwrapCasts(first);
  if (t.isIdentifier(argument)) return reactivity.read(hoistRead(hoist, argument, scope));
  if (!t.isConditionalExpression(argument)) return refuse('useContext argument shape');
  const { test, consequent, alternate } = argument;
  if (!t.isIdentifier(consequent) || !t.isIdentifier(alternate)) {
    return refuse('useContext picks between non-names');
  }
  const picked = t.conditionalExpression(
    test,
    hoistRead(hoist, consequent, scope),
    hoistRead(hoist, alternate, scope),
  );
  return reactivity.read(picked);
}

function refuseBodyLocals(call: NodePath<CallExpression>, owner: NodePath<FunctionDeclaration>) {
  call.traverse({
    Identifier(path) {
      if (!path.isReferencedIdentifier()) return;
      const binding = path.scope.getBinding(path.node.name);
      if (binding?.scope === owner.scope && binding.kind !== 'param') {
        refuse(`hook argument ${path.node.name} is computed in the hook body`);
      }
    },
  });
}

function hoistHookCalls(fn: NodePath<FunctionDeclaration>, rules: IHookRules): IHoist {
  const hoist: IHoist = { statements: [], reads: new Map() };
  fn.get('body').traverse({
    CallExpression(path) {
      const hook = hookNameOf(path.node, rules);
      if (hook === null) return;
      if (path.getFunctionParent() !== fn) refuse(`${hook} inside a nested function`);
      if (hook === REACT_API.useContext) {
        path.replaceWith(contextValue(path.node, hoist, fn.scope, rules.reactivity));
        return;
      }
      if (customHookName(path.node, rules) === null) refuse(`${hook} in a custom hook: no rule yet`);
      refuseBodyLocals(path, fn);
      const local = fn.scope.generateUidIdentifier(hook).name;
      hoist.statements.push(constDeclaration(local, path.node));
      path.replaceWith(rules.reactivity.read(t.identifier(local)));
    },
  });
  return hoist;
}

function typeAsDerived(fn: NodePath<FunctionDeclaration>, rules: IHookRules): void {
  const returned = fn.node.returnType;
  if (!t.isTSTypeAnnotation(returned)) return;
  returned.typeAnnotation = rules.reactivity.derivedType(returned.typeAnnotation);
}

// Hooks that hold state or run code over time: a custom hook calling one ports as a setup body
const SETUP_HOOKS: ReadonlySet<string> = new Set([
  REACT_API.useState,
  REACT_API.useRef,
  REACT_API.useMemo,
  REACT_API.useCallback,
  ...EFFECT_HOOKS,
]);

// The body runs once as the caller's setup; what it returns is read through one derived value
function rewriteSetupComposable(fn: NodePath<FunctionDeclaration>, rules: IHookRules): void {
  const body = fn.get('body');
  rewriteComponentHooks(body, rules);
  let returns = 0;
  body.traverse({ Function: (path) => path.skip(), ReturnStatement: () => void (returns += 1) });
  const last = body.get('body').at(-1);
  if (returns === 0) return;
  if (returns > 1 || !last?.isReturnStatement() || !last.node.argument) {
    return refuse('custom hook with an early return: no rule yet');
  }
  last.node.argument = rules.reactivity.box(t.arrowFunctionExpression([], last.node.argument));
  typeAsDerived(fn, rules);
}

// A hook body runs once in setup: its hook calls are hoisted, the rest becomes one derived value
export function rewriteComposable(fn: NodePath<FunctionDeclaration>, rules: IHookRules): void {
  let isStateful = false;
  fn.get('body').traverse({
    CallExpression(path) {
      if (SETUP_HOOKS.has(hookNameOf(path.node, rules) ?? '')) isStateful = true;
    },
  });
  if (isStateful) {
    rewriteSetupComposable(fn, rules);
    return;
  }
  const hoist = hoistHookCalls(fn, rules);
  const rest = fn.node.body.body;
  const [only] = rest;
  const derived =
    rest.length === 1 && t.isReturnStatement(only) && only.argument
      ? only.argument
      : t.blockStatement(rest);
  const value = rules.reactivity.box(t.arrowFunctionExpression([], derived));
  fn.node.body.body = [...hoist.statements, t.returnStatement(value)];
  typeAsDerived(fn, rules);
}
