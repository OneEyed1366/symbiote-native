// A React render derives its values again each time; a body that runs once would keep the first.
// So a value made from a prop or a state becomes a memo, and what has no memo is refused
import type { Binding, NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  BlockStatement,
  Expression,
  Function as IFunction,
  Node,
  Statement,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { lowerCaughtRender } from '../caught-render.ts';
import { refuse } from '../ledger.ts';
import {
  PROPS,
  REACT_API,
  isFunctionValue,
  isHookName,
  reactCallName,
} from '../react-shapes.ts';
import type { IReactApi } from '../react-shapes.ts';
import {
  foldAccumulatedObjects,
  mergeChainedRest,
  splitFieldReads,
} from './body-derived-fold.ts';
import { flattenNestedProps } from './component-props.ts';
import { foldEarlyReturns } from './early-returns.ts';
import { inlineGuardLocal } from '../type-guard-locals.ts';
import { effectOn } from './render-checks.ts';
import { narrowThrowingGuard } from './throwing-guard.ts';
import { destructureWholeProps } from './whole-props.ts';

// What these hand back is one holder for the component's life
const STABLE_HOOKS: ReadonlySet<string> = new Set<IReactApi>([
  REACT_API.useRef,
  REACT_API.useCallback,
  REACT_API.useId,
]);

// Calls that fill a list or a collection in place
type ICollectionKey = keyof (unknown[] & Set<unknown> & Map<unknown, unknown>);
const FILLERS = [
  'push',
  'unshift',
  'splice',
  'add',
  'set',
] as const satisfies ICollectionKey[];
const GROWING_CALLS: ReadonlySet<string> = new Set(FILLERS);

const INNER_PROPS = 'innerProps';
const CURRENT = 'current';

// What a body holds: the values that change, and what each of its functions reads of them
type IChanging = { values: Set<Binding>; functions: Map<Binding, string[]> };

// A function counts where it is called, as what it reads then goes into the value
function reactiveReads(
  path: NodePath,
  { values, functions }: IChanging,
): string[] {
  const names = new Set<string>();
  const note = (id: NodePath): void => {
    if (!id.isIdentifier() || !id.isReferencedIdentifier()) return;
    const binding = id.scope.getBinding(id.node.name);
    if (!binding) return;
    if (values.has(binding)) names.add(id.node.name);
    if (id.key !== 'callee') return;
    for (const read of functions.get(binding) ?? []) names.add(read);
  };
  note(path);
  path.traverse({ Identifier: note });
  return [...names];
}

const bindingsOf = (path: NodePath): Binding[] =>
  Object.keys(path.getBindingIdentifiers()).flatMap(
    name => path.scope.getBinding(name) ?? [],
  );

// The hook a value calls, `React.useX` read as `useX`; `useRef(x).current` is one stable ref too
function hookOf(
  init: Node | null | undefined,
  react: ReadonlyMap<string, string>,
): string | null {
  const isCurrentRead =
    t.isMemberExpression(init) &&
    !init.computed &&
    t.isIdentifier(init.property, { name: CURRENT });
  const call = isCurrentRead ? init.object : init;
  if (!t.isCallExpression(call)) return null;
  const owned = reactCallName(call, react);
  const name = owned ?? (t.isIdentifier(call.callee) ? call.callee.name : '');
  if (!isHookName(name)) return null;
  return isCurrentRead && name !== REACT_API.useRef ? null : name;
}

// A state nothing sets never changes, so what is made from it may be read once
function changes(
  declarator: NodePath<VariableDeclarator>,
  hook: string,
): boolean {
  if (STABLE_HOOKS.has(hook)) return false;
  const { id } = declarator.node;
  if (hook !== REACT_API.useState || !t.isArrayPattern(id)) return true;
  const [, setter] = id.elements;
  return (
    t.isIdentifier(setter) &&
    declarator.scope.getBinding(setter.name)?.referenced === true
  );
}

// В `useEffect(..., [])` условие сохраняет сужение типов из первого рендера
function isMountGuard(
  binding: Binding,
  react: ReadonlyMap<string, string>,
): boolean {
  return (
    binding.referenced &&
    binding.referencePaths.every(read => {
      if (!read.parentPath?.isIfStatement() || read.key !== 'test')
        return false;
      const callback = read.getFunctionParent();
      const call = callback?.parentPath;
      if (
        !call?.isCallExpression() ||
        hookOf(call.node, react) !== REACT_API.useEffect
      )
        return false;
      const [run, deps] = call.node.arguments;
      return (
        run === callback?.node &&
        t.isArrayExpression(deps) &&
        deps.elements.length === 0
      );
    })
  );
}

// Reuse a zero-arg arrow IIFE as the memo getter directly instead of double-wrapping it
function toMemoGetter(init: Expression): ArrowFunctionExpression {
  if (!t.isCallExpression(init) || init.arguments.length > 0)
    return t.arrowFunctionExpression([], init);
  const { callee } = init;
  if (
    t.isArrowFunctionExpression(callee) &&
    callee.params.length === 0 &&
    !callee.async
  ) {
    return callee;
  }
  return t.arrowFunctionExpression([], init);
}

// Kept apart so hook tracking stays separate from folding plain derived locals
function trackHookDeclarator(
  declarator: NodePath<VariableDeclarator>,
  hook: string | null,
  bound: Binding[],
  changing: IChanging,
): boolean {
  if (hook === null) return false;
  if (changes(declarator, hook))
    bound.forEach(each => changing.values.add(each));
  return true;
}

function memoizeDeclarator(
  declarator: NodePath<VariableDeclarator>,
  changing: IChanging,
  react: Map<string, string>,
): void {
  const hook = hookOf(declarator.node.init, react);
  const bound = bindingsOf(declarator.get('id'));
  if (trackHookDeclarator(declarator, hook, bound, changing)) return;
  const { id, init } = declarator.node;
  const value = declarator.get('init');
  if (!init || !value.isExpression()) return;
  if (inlineGuardLocal(declarator)) return;
  const names = reactiveReads(value, changing);
  const [first] = bound;
  // A function reads what it reads when it is called, so it needs no memo of its own
  if (isFunctionValue(value.node)) {
    if (first) changing.functions.set(first, names);
    return;
  }
  if (names.length === 0) return;
  if (!t.isIdentifier(id) || !first || first.constantViolations.length > 0) {
    refuse(
      `${first?.identifier.name ?? 'a value'} is derived in the body: no rule`,
    );
  }
  if (isMountGuard(first, react)) return;
  react.set(REACT_API.useMemo, REACT_API.useMemo);
  const getter = toMemoGetter(init);
  if (t.isTSTypeAnnotation(id.typeAnnotation)) {
    getter.returnType = id.typeAnnotation;
    delete id.typeAnnotation;
  }
  declarator.node.init = t.callExpression(t.identifier(REACT_API.useMemo), [
    getter,
  ]);
  changing.values.add(first);
}

// `if (count > 0) hint = 'some'` writes a body local from what changes: no one value stands for it.
// A ref is the exception, as it is filled for later and not for this render
function refuseWrites(
  statement: NodePath<Statement>,
  body: NodePath,
  react: ReadonlyMap<string, string>,
): void {
  const refuseTarget = (path: NodePath, target: Node) => {
    let root = target;
    while (t.isMemberExpression(root)) root = root.object;
    if (!t.isIdentifier(root)) return;
    const binding = path.scope.getBinding(root.name);
    if (binding?.scope !== body.scope) return;
    const declared = binding.path.node;
    const init = t.isVariableDeclarator(declared) ? declared.init : null;
    if (hookOf(init, react) !== REACT_API.useRef) {
      refuse(`${root.name} is assigned in the body: no rule`);
    }
  };
  statement.traverse({
    // A function writes when it is called
    Function: path => path.skip(),
    AssignmentExpression: write => refuseTarget(write, write.node.left),
    CallExpression(call) {
      const { callee } = call.node;
      if (!t.isMemberExpression(callee) || !t.isIdentifier(callee.property))
        return;
      if (GROWING_CALLS.has(callee.property.name))
        refuseTarget(call, callee.object);
    },
  });
}

// A render repeats a call or a check over what changed; the port repeats it in an effect
function repeatOnChange(
  statement: NodePath<Statement>,
  changing: IChanging,
  react: Map<string, string>,
): void {
  const names = reactiveReads(statement, changing);
  const expression = statement.isExpressionStatement()
    ? statement.node.expression
    : null;
  let isReturning = false;
  statement.traverse({
    Function: path => path.skip(),
    ReturnStatement: () => {
      isReturning = true;
    },
  });
  if (names.length === 0 || hookOf(expression, react) !== null || isReturning)
    return;
  if (narrowThrowingGuard(statement, react)) return;
  const effect = effectOn(statement.node, names, react);
  effect.extra = { fromRender: true };
  statement.replaceWith(effect);
  statement.skip();
}

// The `if`s right below a `let` that fill it and nothing else, none where it is written elsewhere
function stepsOf(
  below: NodePath<Statement>[],
  name: string,
  writes: NodePath[],
) {
  const steps: NodePath<Statement>[] = [];
  for (const next of below) {
    if (!next.isIfStatement()) break;
    const targets: Node[] = [];
    next.traverse({
      AssignmentExpression: write => void targets.push(write.node.left),
      UpdateExpression: write => void targets.push(write.node.argument),
    });
    const isFilling =
      targets.length > 0 &&
      targets.every(each => t.isIdentifier(each, { name }));
    if (!isFilling) break;
    steps.push(next);
  }
  const isWhole = writes.every(write =>
    steps.some(step => write.find(path => path === step)),
  );
  return isWhole ? steps : [];
}

// `let n = x; if (n < 1) n = 1;` is one value written in steps, so it becomes one memo
function foldSteppedLets(
  body: NodePath<BlockStatement>,
  react: Map<string, string>,
): void {
  const statements = body.get('body');
  for (const [index, statement] of statements.entries()) {
    if (!statement.isVariableDeclaration({ kind: 'let' })) continue;
    const [{ id }, ...others] = statement.node.declarations;
    if (others.length > 0 || !t.isIdentifier(id)) continue;
    const writes = body.scope.getBinding(id.name)?.constantViolations ?? [];
    const steps = stepsOf(statements.slice(index + 1), id.name, writes);
    if (steps.length === 0) continue;
    const made = [
      statement.node,
      ...steps.map(step => step.node),
      t.returnStatement(id),
    ];
    const getter = t.arrowFunctionExpression([], t.blockStatement(made));
    const memo = t.callExpression(t.identifier(REACT_API.useMemo), [getter]);
    react.set(REACT_API.useMemo, REACT_API.useMemo);
    steps.forEach(step => step.remove());
    const name = t.identifier(id.name);
    statement.replaceWith(
      t.variableDeclaration('const', [t.variableDeclarator(name, memo)]),
    );
  }
}

// One statement of the body, in order, so a later one sees what an earlier one made changing
function trackStatement(
  statement: NodePath<Statement>,
  body: NodePath,
  changing: IChanging,
  react: Map<string, string>,
): void {
  if (statement.isReturnStatement()) return;
  if (statement.isVariableDeclaration()) {
    for (const declarator of statement.get('declarations')) {
      memoizeDeclarator(declarator, changing, react);
    }
    return;
  }
  if (statement.isFunctionDeclaration()) {
    const binding = body.scope.getBinding(statement.node.id?.name ?? '');
    if (binding)
      changing.functions.set(binding, reactiveReads(statement, changing));
    return;
  }
  if (reactiveReads(statement, changing).length > 0)
    refuseWrites(statement, body, react);
  repeatOnChange(statement, changing, react);
}

// Hooks and components share the same dependency walk once their reactive inputs are known
export function memoLocalsFrom(
  body: NodePath<BlockStatement>,
  params: readonly NodePath[],
  react: Map<string, string>,
  hasJsxExpressions = false,
): void {
  splitFieldReads(body.node, body.scope);
  body.scope.crawl();
  foldAccumulatedObjects(body, {
    react,
    hookOf,
    growingCalls: GROWING_CALLS,
    hasJsxExpressions,
  });
  body.scope.crawl();
  const changing: IChanging = {
    values: new Set(params.flatMap(bindingsOf)),
    functions: new Map(),
  };
  for (const statement of body.get('body'))
    trackStatement(statement, body, changing, react);
  body.scope.crawl();
}

export function memoDerivedLocals(
  fn: NodePath<IFunction>,
  react: Map<string, string>,
  hasJsxExpressions = false,
): void {
  destructureWholeProps(fn);
  fn.scope.crawl();
  mergeChainedRest(fn);
  flattenNestedProps(fn, react);
  lowerCaughtRender(fn, react);
  fn.scope.crawl();
  const block = fn.node.body;
  // A memo holds one value and a guard moves one `const` at a time: a pattern becomes one per field
  // Props left whole above are left for the refusal, which a split pattern would get past
  if (t.isBlockStatement(block) && !t.isIdentifier(fn.node.params[0])) {
    splitFieldReads(block, fn.scope);
    fn.scope.crawl();
  }
  foldEarlyReturns(fn, react);
  fn.scope.crawl();
  const body = fn.get('body');
  if (!body.isBlockStatement()) return;
  const [props] = fn.get('params');
  // Props still taken whole are refused where the component is printed, by that name
  if (props?.isIdentifier()) return;
  // A crawl makes new bindings, so the folding comes before any of them is noted
  foldSteppedLets(body, react);
  fn.scope.crawl();
  // A port calls the component's own props `props`, so a local of that name moves aside
  const local = fn.scope.getOwnBinding(PROPS);
  if (local && local.kind !== 'param') {
    const free = fn.scope.hasBinding(INNER_PROPS)
      ? fn.scope.generateUid(PROPS)
      : INNER_PROPS;
    fn.scope.rename(PROPS, free);
  }
  memoLocalsFrom(body, props ? [props] : [], react, hasJsxExpressions);
}
