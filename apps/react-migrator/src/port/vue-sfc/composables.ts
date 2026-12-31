// A custom React hook rewritten as a composable: its body runs once, in the caller's setup
import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  FunctionDeclaration,
  TSDeclareFunction,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { isReanimatedWrapper } from '../reanimated-hooks.ts';
import { memoLocalsFrom } from './body-derived.ts';
import {
  countReturns,
  hasBuildGuard,
  hoistHookCalls,
  isStatefulHook,
} from './composable-hoist.ts';
import { defaultedParams, readParamsOverTime } from './defaulted-params.ts';
import { rewriteStoreStatements } from './external-store.ts';
import { boxOwnReturns, forwardsHook } from './forwarded-hooks.ts';
import {
  constDeclaration,
  hookNameOf,
  rewriteComponentHooks,
} from './hooks.ts';
import type { IHookRules } from './hooks.ts';
import { reactiveParamsOf } from './reactive-arguments.ts';
import { captureInitializedRef, refPrefix } from './ref-returns.ts';
import { canReturn } from './react-use.ts';
import { derivedHookReturns } from '../derived-hooks.ts';

// The `export function useX(): A;` lines above a hook's body say what it returns too
function overloadsOf(fn: NodePath<FunctionDeclaration>): TSDeclareFunction[] {
  const program = fn.findParent(path => path.isProgram());
  if (!program?.isProgram()) return [];
  return program.node.body.flatMap(statement => {
    const declaration = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    const isOverload =
      t.isTSDeclareFunction(declaration) &&
      declaration.id?.name === fn.node.id?.name;
    return isOverload ? [declaration] : [];
  });
}

function typeAsDerived(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
): void {
  for (const signature of [fn.node, ...overloadsOf(fn)]) {
    const returned = signature.returnType;
    if (!t.isTSTypeAnnotation(returned)) continue;
    returned.typeAnnotation = rules.reactivity.derivedType(
      returned.typeAnnotation,
    );
    const name = fn.node.id?.name;
    if (name) derivedHookReturns.set(name, rules.reactivity.derivedType);
  }
}

// The getter says what upstream's hook returned, so a tuple does not widen to an array inside it
function typedGetter(
  fn: NodePath<FunctionDeclaration>,
  body: ArrowFunctionExpression['body'],
  typeOf: (declared: TSType) => TSType = declared => declared,
): ArrowFunctionExpression {
  const getter = t.arrowFunctionExpression([], body);
  const declared = fn.node.returnType;
  if (t.isTSTypeAnnotation(declared)) {
    getter.returnType = t.tsTypeAnnotation(
      typeOf(t.cloneNode(declared.typeAnnotation)),
    );
  }
  return getter;
}

// A port finds a hook in a declaration, so a returned hook call names its result first
function nameReturnedHook(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
): void {
  const last = fn.get('body').get('body').at(-1);
  if (!last?.isReturnStatement()) return;
  const call = last.node.argument;
  if (!t.isCallExpression(call)) return;
  const hook = hookNameOf(call, rules);
  if (hook === null) return;
  // Moving `useMemo` out of `return` drops the hook's contextual return type
  const factory = call.arguments[0];
  const isUntypedFactory =
    (t.isArrowFunctionExpression(factory) || t.isFunctionExpression(factory)) &&
    !factory.returnType;
  if (
    hook === 'useMemo' &&
    t.isTSTypeAnnotation(fn.node.returnType) &&
    isUntypedFactory
  ) {
    factory.returnType = t.cloneNode(fn.node.returnType, true);
  }
  const local = fn.scope.generateUidIdentifier(hook).name;
  last.insertBefore(constDeclaration(local, call));
  last.node.argument = t.identifier(local);
}

// The body runs once as the caller's setup; what it returns is read through one derived value
function rewriteSetupComposable(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  positions: ReadonlySet<number>,
): void {
  const body = fn.get('body');
  const react = new Map(rules.react);
  if (positions.size > 0) {
    fn.scope.crawl();
    const reactive = fn
      .get('params')
      .filter((_, index) => positions.has(index));
    memoLocalsFrom(body, reactive, react);
  }
  readParamsOverTime(fn, rules, positions);
  nameReturnedHook(fn, rules);
  rewriteStoreStatements(body, rules, react, []);
  const refs = refPrefix(body, rules);
  rewriteComponentHooks(body, { ...rules, react });
  const returns = countReturns(body);
  const last = body.get('body').at(-1);
  if (returns === 0 || (returns === 1 && hasBuildGuard(fn))) return;
  if (!last?.isReturnStatement() || !last.node.argument)
    return refuse('custom hook with an early return: no rule yet');
  if (returns > 1) {
    const start = refs || body.get('body').findIndex(canReturn);
    if (start < 0) {
      return refuse('custom hook with an early return: no rule yet');
    }
    const getter = typedGetter(
      fn,
      t.blockStatement(body.node.body.splice(start)),
    );
    body.node.body.push(t.returnStatement(rules.reactivity.box(getter)));
    typeAsDerived(fn, rules);
    return;
  }
  if (refs) captureInitializedRef(last);
  last.node.argument = rules.reactivity.box(
    typedGetter(fn, last.node.argument),
  );
  typeAsDerived(fn, rules);
}

// A hook body runs once in setup: its hook calls are hoisted, the rest becomes one derived value
export function rewriteComposable(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
): void {
  // Plain forwarding wrappers over react-native-reanimated must match their re-export twin
  if (isReanimatedWrapper(fn.node)) return;
  const positions = reactiveParamsOf(fn.node.id?.name ?? '');
  const defaults = defaultedParams(fn, rules.reactivity, positions);
  rewriteBody(fn, rules, positions);
  for (const { index, input } of defaults) fn.node.params[index] = input;
  const { body } = fn.node;
  body.body.unshift(...defaults.map(each => each.declaration));
}

function rewriteBody(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  positions: ReadonlySet<number>,
): void {
  if (forwardsHook(fn)) {
    readParamsOverTime(fn, rules, positions);
    const { box, valueType } = rules.reactivity;
    boxOwnReturns(fn, value => box(typedGetter(fn, value, valueType)));
    return;
  }
  if (isStatefulHook(fn, rules)) {
    rewriteSetupComposable(fn, rules, positions);
    return;
  }
  readParamsOverTime(fn, rules, positions);
  const hoist = hoistHookCalls(fn, rules);
  const rest = fn.node.body.body;
  if (countReturns(fn.get('body')) === 0) {
    fn.node.body.body = [...hoist.statements, ...rest];
    return;
  }
  const [only] = rest;
  const derived =
    rest.length === 1 && t.isReturnStatement(only) && only.argument
      ? only.argument
      : t.blockStatement(rest);
  const value = rules.reactivity.box(typedGetter(fn, derived));
  fn.node.body.body = [...hoist.statements, t.returnStatement(value)];
  typeAsDerived(fn, rules);
}
