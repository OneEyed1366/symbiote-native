import type { Binding, NodePath, Scope } from '@babel/traverse';
import type {
  BlockStatement,
  CallExpression,
  Expression,
  FunctionDeclaration,
  Identifier,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { REACT_API, unwrapCasts } from '../react-shapes.ts';
import { isReanimatedHook } from '../reanimated-hooks.ts';
import { forwardsHook } from './forwarded-hooks.ts';
import {
  EFFECT_HOOKS,
  constDeclaration,
  customHookName,
  hookNameOf,
  readContext,
} from './hooks.ts';
import type { IHookRules, IReactivity } from './hooks.ts';
import { boxHookArguments, dropInlinedLocals } from './reactive-arguments.ts';
import type { IInlining } from './reactive-arguments.ts';

type IHoist = {
  statements: Statement[];
  reads: Map<string, string>;
  // Names holding hoisted hook results, and body locals lifted ahead of them
  results: Set<string>;
  lifted: Set<string>;
  // Body locals inlined into argument getters; none are kept as no hook here produces a value
  inlining: IInlining;
};

type ILiftContext = {
  owner: NodePath<FunctionDeclaration>;
  hoist: IHoist;
  rules: IHookRules;
  allowHookResult?: boolean;
};

// Hooks that hold state or run code over time: a custom hook calling one ports as a setup body
const SETUP_HOOKS: ReadonlySet<string> = new Set([
  REACT_API.useState,
  REACT_API.useReducer,
  REACT_API.useRef,
  REACT_API.useMemo,
  REACT_API.useCallback,
  REACT_API.useId,
  'useSyncExternalStore',
  ...EFFECT_HOOKS,
]);

export function countReturns(body: NodePath<BlockStatement>): number {
  let returns = 0;
  body.traverse({
    Function: path => path.skip(),
    ReturnStatement: () => void (returns += 1),
  });
  return returns;
}

export function isStatefulHook(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
): boolean {
  return hasSetupHook(fn.get('body'), rules);
}

// Reused by `external-store.ts` to detect stateful hook closures inside factories
export function hasSetupHook(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
): boolean {
  let isStateful = false;
  body.traverse({
    CallExpression(path) {
      if (SETUP_HOOKS.has(hookNameOf(path.node, rules) ?? ''))
        isStateful = true;
    },
  });
  return isStateful;
}

// The global `__DEV__` stays fixed across renders
export function hasBuildGuard(fn: NodePath<FunctionDeclaration>): boolean {
  const [first] = fn.node.body.body;
  if (!t.isIfStatement(first) || first.alternate) return false;
  const { test, consequent } = first;
  const flag = t.isUnaryExpression(test, { operator: '!' })
    ? test.argument
    : test;
  if (
    !t.isIdentifier(flag, { name: '__DEV__' }) ||
    fn.scope.getBinding(flag.name)
  )
    return false;
  const branch = t.isBlockStatement(consequent)
    ? consequent.body
    : [consequent];
  return (
    branch.length === 1 && t.isReturnStatement(branch[0]) && !branch[0].argument
  );
}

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

function hasHookOrResult(
  node: NodePath,
  hoist: IHoist,
  rules: IHookRules,
  allowHookResult: boolean,
): boolean {
  let isFound =
    node.isCallExpression() && hookNameOf(node.node, rules) !== null;
  node.traverse({
    CallExpression(call) {
      if (hookNameOf(call.node, rules) !== null) isFound = true;
    },
    Identifier(path) {
      if (!allowHookResult && hoist.results.has(path.node.name)) isFound = true;
    },
  });
  return isFound;
}

function liftableDeclaration(binding: Binding, allowHookResult: boolean) {
  const { name } = binding.identifier;
  const computed = `hook argument ${name} is computed in the hook body`;
  const declarator = binding.path;
  if (!declarator.isVariableDeclarator()) return refuse(computed);
  const { id } = declarator.node;
  const isPattern = t.isObjectPattern(id) || t.isArrayPattern(id);
  if (!t.isIdentifier(id) && !(allowHookResult && isPattern))
    return refuse(computed);
  const declaration = declarator.parentPath;
  if (!declaration?.isVariableDeclaration({ kind: 'const' }))
    return refuse(computed);
  const init = declarator.get('init');
  if (declaration.node.declarations.length !== 1 || !init.isExpression())
    return refuse(computed);
  return { declarator, declaration, init };
}

// Reanimated hooks run once in setup, so they may also take a hoisted hook's destructured result
function liftLocal(binding: Binding, context: ILiftContext): void {
  const { owner, hoist, rules, allowHookResult = false } = context;
  const { name } = binding.identifier;
  if (hoist.lifted.has(name)) return;
  const { declarator, declaration, init } = liftableDeclaration(
    binding,
    allowHookResult,
  );
  if (hasHookOrResult(init, hoist, rules, allowHookResult)) {
    return refuse(
      `hook argument ${name} is made from what another hook hands back`,
    );
  }
  for (const read of bodyLocalsRead(declarator, owner)) {
    if (!hoist.results.has(read.identifier.name)) liftLocal(read, context);
  }
  hoist.statements.push(declaration.node);
  for (const bound of Object.keys(t.getBindingIdentifiers(declarator.node.id)))
    hoist.lifted.add(bound);
  declaration.remove();
}

// Keep branch locals with the registration so a disabled handler never runs in setup
function hoistGuardedRegistration(
  path: NodePath<CallExpression>,
  context: ILiftContext,
): boolean {
  const assignment = path.parentPath;
  if (!assignment.isAssignmentExpression({ operator: '=' })) return false;
  const { left } = assignment.node;
  if (!t.isIdentifier(left)) return false;
  const statement = assignment.parentPath;
  if (!statement.isExpressionStatement()) return false;
  const block = statement.parentPath;
  if (!block.isBlockStatement() || block.node.body.at(-1) !== statement.node)
    return false;
  const guard = block.parentPath;
  if (!guard.isIfStatement() || guard.node.alternate) return false;
  const { owner, hoist, rules } = context;
  if (guard.parentPath.node !== owner.node.body) return false;
  const setup = block.node.body.slice(0, -1);
  if (!setup.every(step => t.isVariableDeclaration(step, { kind: 'const' })))
    return false;
  const destination = owner.scope.getBinding(left.name);
  if (!destination?.path.isVariableDeclarator() || destination.path.node.init)
    return false;
  for (const read of bodyLocalsRead(guard, owner)) {
    if (read !== destination)
      liftLocal(read, { ...context, allowHookResult: true });
  }
  const local = owner.scope.generateUidIdentifier('registration');
  const run = t.arrowFunctionExpression(
    [],
    t.blockStatement([...setup, t.returnStatement(path.node)]),
  );
  const init = t.conditionalExpression(
    guard.node.test,
    t.callExpression(run, []),
    t.identifier('undefined'),
  );
  hoist.statements.push(constDeclaration(local.name, init));
  hoist.results.add(local.name);
  const attached = t.binaryExpression('!==', local, t.identifier('undefined'));
  const result = rules.reactivity.read(t.cloneNode(local));
  const assign = t.expressionStatement(
    t.assignmentExpression('=', left, result),
  );
  guard.replaceWith(t.ifStatement(attached, t.blockStatement([assign])));
  return true;
}

function hoistCustomHookCall(
  path: NodePath<CallExpression>,
  hook: string,
  context: ILiftContext,
): void {
  const { owner: fn, hoist, rules } = context;
  boxHookArguments(path, fn.scope, rules.reactivity.box, {
    ...hoist.inlining,
    accessors: hoist.results,
  });
  if (hoistGuardedRegistration(path, context)) return;
  for (const read of bodyLocalsRead(path, fn)) liftLocal(read, context);
  if (path.parentPath.isExpressionStatement()) {
    const { callee } = path.node;
    const target = t.isIdentifier(callee)
      ? path.scope.getBinding(callee.name)?.path
      : undefined;
    let isDerived = false;
    if (target?.isFunctionDeclaration()) {
      const returns = countReturns(target.get('body'));
      isDerived =
        forwardsHook(target) ||
        (!isStatefulHook(target, rules) &&
          returns > 0 &&
          !(returns === 1 && hasBuildGuard(target)));
    }
    const call = isDerived ? rules.reactivity.read(path.node) : path.node;
    hoist.statements.push(t.expressionStatement(call));
    path.parentPath.remove();
    return;
  }
  const local = fn.scope.generateUidIdentifier(hook).name;
  hoist.results.add(local);
  hoist.statements.push(constDeclaration(local, path.node));
  path.replaceWith(rules.reactivity.read(t.identifier(local)));
}

// Kept apart so `hoistHookCalls` stays flat
function hoistReanimatedHook(
  path: NodePath<CallExpression>,
  owner: NodePath<FunctionDeclaration>,
  hoist: IHoist,
  rules: IHookRules,
): void {
  boxHookArguments(path, owner.scope, rules.reactivity.box, hoist.inlining);
  const context = { owner, hoist, rules, allowHookResult: true };
  for (const read of bodyLocalsRead(path, owner)) liftLocal(read, context);
  const local = owner.scope.generateUidIdentifier('shared');
  const binding = t.cloneNode(local);
  if (
    path.parentPath.isReturnStatement() &&
    t.isTSTypeAnnotation(owner.node.returnType)
  )
    binding.typeAnnotation = t.cloneNode(owner.node.returnType);
  hoist.statements.push(
    t.variableDeclaration('const', [t.variableDeclarator(binding, path.node)]),
  );
  path.replaceWith(local);
}

export function hoistHookCalls(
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
      if (isReanimatedHook(path.node) && path.getFunctionParent() === fn) {
        hoistReanimatedHook(path, fn, hoist, rules);
        return;
      }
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
      hoistCustomHookCall(path, hook, { owner: fn, hoist, rules });
    },
  });
  if (hoist.inlining.inlined.size > 0)
    dropInlinedLocals(fn.scope, hoist.inlining.inlined);
  return hoist;
}
