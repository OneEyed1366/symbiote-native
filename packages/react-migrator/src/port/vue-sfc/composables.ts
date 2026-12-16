// A custom React hook rewritten as a composable: its body runs once, in the caller's setup
import type { Binding, NodePath, Scope } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  CallExpression,
  Expression,
  FunctionDeclaration,
  Identifier,
  Node,
  ObjectPattern,
  Statement,
  TSDeclareFunction,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { REACT_API, unwrapCasts } from '../react-shapes.ts';
import { memoLocalsFrom } from './body-derived.ts';
import { boxOwnReturns, forwardsHook } from './forwarded-hooks.ts';
import {
  EFFECT_HOOKS,
  constDeclaration,
  customHookName,
  hookNameOf,
  readContext,
  replaceReads,
  rewriteComponentHooks,
} from './hooks.ts';
import type { IHookRules, IReactivity } from './hooks.ts';
import { snapshotElementReads } from './element-reads.ts';
import {
  boxHookArguments,
  dropInlinedLocals,
  reactiveParamsOf,
} from './reactive-arguments.ts';
import type { IInlining } from './reactive-arguments.ts';

type IHoist = {
  statements: Statement[];
  reads: Map<string, string>;
  // The names the hoisted hook calls hold their results under, and the body locals made up front
  results: Set<string>;
  lifted: Set<string>;
  // The body locals an argument moved into its getter, none kept as no hook here makes a value
  inlining: IInlining;
};

function hoistRead(
  hoist: IHoist,
  context: Identifier,
  scope: Scope,
): Identifier {
  const known = hoist.reads.get(context.name);
  if (known !== undefined) return t.identifier(known);
  const local = scope.generateUidIdentifier(context.name).name;
  hoist.reads.set(context.name, local);
  hoist.statements.push(constDeclaration(local, readContext(context)));
  return t.identifier(local);
}

// `useContext(a ? A : B)` reads both contexts up front and picks one where the value is used
function contextValue(
  call: CallExpression,
  hoist: IHoist,
  scope: Scope,
  reactivity: IReactivity,
): Expression {
  const [first] = call.arguments;
  const argument = first === undefined ? first : unwrapCasts(first);
  if (t.isIdentifier(argument))
    return reactivity.read(hoistRead(hoist, argument, scope));
  if (!t.isConditionalExpression(argument))
    return refuse('useContext argument shape');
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

// The body locals a node reads, as the bindings that hold them
function bodyLocalsRead(
  node: NodePath,
  owner: NodePath<FunctionDeclaration>,
): Binding[] {
  const found: Binding[] = [];
  node.traverse({
    Identifier(path) {
      if (!path.isReferencedIdentifier()) return;
      const binding = path.scope.getBinding(path.node.name);
      if (binding?.scope === owner.scope && binding.kind !== 'param')
        found.push(binding);
    },
  });
  return found;
}

// Whether a node calls a hook, or names what a hoisted hook call handed back
function hasHookOrResult(
  node: NodePath,
  hoist: IHoist,
  rules: IHookRules,
): boolean {
  let isFound =
    node.isCallExpression() && hookNameOf(node.node, rules) !== null;
  node.traverse({
    CallExpression(call) {
      if (hookNameOf(call.node, rules) !== null) isFound = true;
    },
    Identifier(path) {
      if (hoist.results.has(path.node.name)) isFound = true;
    },
  });
  return isFound;
}

// A plain `const` is made up front, once, as the hook that takes it is. What another hook handed
// back is read over time, which a value made once would miss
function liftLocal(
  binding: Binding,
  owner: NodePath<FunctionDeclaration>,
  hoist: IHoist,
  rules: IHookRules,
): void {
  const { name } = binding.identifier;
  if (hoist.lifted.has(name)) return;
  // `const name = value;` alone in its statement is the only shape that can move as it is
  const computed = `hook argument ${name} is computed in the hook body`;
  const declarator = binding.path;
  if (
    !declarator.isVariableDeclarator() ||
    !t.isIdentifier(declarator.node.id)
  ) {
    return refuse(computed);
  }
  const declaration = declarator.parentPath;
  if (!declaration?.isVariableDeclaration({ kind: 'const' }))
    return refuse(computed);
  const init = declarator.get('init');
  if (declaration.node.declarations.length !== 1 || !init.isExpression())
    return refuse(computed);
  if (hasHookOrResult(init, hoist, rules)) {
    return refuse(
      `hook argument ${name} is made from what another hook hands back`,
    );
  }
  for (const read of bodyLocalsRead(init, owner))
    liftLocal(read, owner, hoist, rules);
  hoist.statements.push(declaration.node);
  hoist.lifted.add(name);
  declaration.remove();
}

function hoistHookCalls(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
): IHoist {
  const hoist: IHoist = {
    statements: [],
    reads: new Map(),
    results: new Set(),
    lifted: new Set(),
    inlining: { inlined: new Set(), kept: new Set() },
  };
  fn.get('body').traverse({
    CallExpression(path) {
      const hook = hookNameOf(path.node, rules);
      if (hook === null) return;
      if (path.getFunctionParent() !== fn)
        refuse(`${hook} inside a nested function`);
      if (hook === REACT_API.useContext) {
        path.replaceWith(
          contextValue(path.node, hoist, fn.scope, rules.reactivity),
        );
        return;
      }
      if (customHookName(path.node, rules) === null)
        refuse(`${hook} in a custom hook: no rule yet`);
      boxHookArguments(path, fn.scope, rules.reactivity.box, hoist.inlining);
      for (const read of bodyLocalsRead(path, fn))
        liftLocal(read, fn, hoist, rules);
      const local = fn.scope.generateUidIdentifier(hook).name;
      hoist.results.add(local);
      hoist.statements.push(constDeclaration(local, path.node));
      path.replaceWith(rules.reactivity.read(t.identifier(local)));
    },
  });
  if (hoist.inlining.inlined.size > 0)
    dropInlinedLocals(fn.scope, hoist.inlining.inlined);
  return hoist;
}

const plainMember = (node: Node): string =>
  t.isIdentifier(node)
    ? node.name
    : refuse('hook parameter with a nested or defaulted name');

// `({ a, b: c })` takes one value, so each member is read off what that value holds now
function readMembersOverTime(
  fn: NodePath<FunctionDeclaration>,
  param: NodePath<ObjectPattern>,
  rules: IHookRules,
): void {
  const whole = fn.scope.generateUidIdentifier('options');
  whole.typeAnnotation = param.node.typeAnnotation;
  for (const property of param.node.properties) {
    if (!t.isObjectProperty(property))
      return refuse('hook parameter with a rest is read over time');
    const key = plainMember(property.key);
    const read = (): Expression =>
      t.memberExpression(
        rules.reactivity.read(t.identifier(whole.name)),
        t.identifier(key),
      );
    replaceReads(fn.scope, plainMember(property.value), read);
  }
  param.replaceWith(whole);
}

// A parameter its callers hand over as a getter is read through it wherever the body uses it
function readParamsOverTime(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  positions: ReadonlySet<number>,
): void {
  if (positions.size === 0) return;
  fn.scope.crawl();
  for (const [index, param] of fn.get('params').entries()) {
    if (!positions.has(index)) continue;
    if (!param.isIdentifier() && !param.isObjectPattern())
      return refuse(`hook parameter ${index} is read over time, not a name`);
    const { typeAnnotation } = param.node;
    if (t.isTSTypeAnnotation(typeAnnotation)) {
      typeAnnotation.typeAnnotation = rules.reactivity.derivedType(
        typeAnnotation.typeAnnotation,
      );
    }
    if (param.isObjectPattern()) {
      readMembersOverTime(fn, param, rules);
      continue;
    }
    const { name } = param.node;
    const read = (): Expression => rules.reactivity.read(t.identifier(name));
    const binding = fn.scope.getBinding(name);
    snapshotElementReads(binding, fn.scope, read, () =>
      replaceReads(fn.scope, name, read),
    );
  }
}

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
  }
}

// Hooks that hold state or run code over time: a custom hook calling one ports as a setup body
const SETUP_HOOKS: ReadonlySet<string> = new Set([
  REACT_API.useState,
  REACT_API.useReducer,
  REACT_API.useRef,
  REACT_API.useMemo,
  REACT_API.useCallback,
  REACT_API.useId,
  ...EFFECT_HOOKS,
]);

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
  rewriteComponentHooks(body, { ...rules, react });
  let returns = 0;
  body.traverse({
    Function: path => path.skip(),
    ReturnStatement: () => void (returns += 1),
  });
  const last = body.get('body').at(-1);
  if (returns === 0) return;
  if (returns > 1 || !last?.isReturnStatement() || !last.node.argument) {
    return refuse('custom hook with an early return: no rule yet');
  }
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
  const positions = reactiveParamsOf(fn.node.id?.name ?? '');
  if (forwardsHook(fn)) {
    readParamsOverTime(fn, rules, positions);
    const { box, valueType } = rules.reactivity;
    boxOwnReturns(fn, value => box(typedGetter(fn, value, valueType)));
    return;
  }
  let isStateful = false;
  fn.get('body').traverse({
    CallExpression(path) {
      if (SETUP_HOOKS.has(hookNameOf(path.node, rules) ?? ''))
        isStateful = true;
    },
  });
  if (isStateful) {
    rewriteSetupComposable(fn, rules, positions);
    return;
  }
  readParamsOverTime(fn, rules, positions);
  const hoist = hoistHookCalls(fn, rules);
  const rest = fn.node.body.body;
  const [only] = rest;
  const derived =
    rest.length === 1 && t.isReturnStatement(only) && only.argument
      ? only.argument
      : t.blockStatement(rest);
  const value = rules.reactivity.box(typedGetter(fn, derived));
  fn.node.body.body = [...hoist.statements, t.returnStatement(value)];
  typeAsDerived(fn, rules);
}
