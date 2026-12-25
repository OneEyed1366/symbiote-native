// A hook handed what another hook made takes it as a value read over time, not one read once
import type { Binding, NodePath, Scope } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  CallExpression,
  Expression,
  Function as IFunction,
  Identifier,
  Node,
  Program,
  SpreadElement,
  TSDeclareFunction,
} from '@babel/types';
import { babelTypes as t, parseFile, traverse } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { isLocalTypeReference } from '../open-types.ts';
import { REACT_API, isHookName } from '../react-shapes.ts';
import type { IReactApi } from '../react-shapes.ts';
import {
  classifyReanimatedHooks,
  isReanimatedHook,
} from '../reanimated-hooks.ts';
import { HookCallbacks, inlineCallbacks } from './hook-inputs.ts';
import { StoreFactories, storeArgumentBox } from './store-arguments.ts';
import { renderChecksIn } from './render-checks.ts';
import {
  isPatternUnused,
  isSimpleSource,
  pruneObjectPattern,
  resolvePattern,
} from './local-patterns.ts';

// Collect before parameter rewriting wraps types in the target's reactive getter
export function hookInputTypes(
  program: NodePath<Program>,
): ReadonlySet<string> {
  const names = new Set<string>();
  const record = (
    path: NodePath<IFunction | TSDeclareFunction>,
    name: string,
  ): void => {
    const isHook = isHookName(name);
    for (const param of path.get('params')) {
      const annotation = param.get('typeAnnotation');
      if (Array.isArray(annotation) || !annotation.isTSTypeAnnotation())
        continue;
      annotation.traverse({
        TSTypeReference(reference) {
          if (
            !isHook &&
            !reference.findParent(parent => parent.isTSPropertySignature())
          )
            return;
          const { typeName } = reference.node;
          if (
            t.isIdentifier(typeName) &&
            !isLocalTypeReference(reference.get('typeName'))
          )
            names.add(typeName.name);
        },
      });
    }
  };
  program.traverse({
    Function(path) {
      const parent = path.parentPath;
      const declared = path.isFunctionDeclaration() ? path.node.id : null;
      const id = parent?.isVariableDeclarator() ? parent.node.id : declared;
      if (t.isIdentifier(id)) record(path, id.name);
      path.skip();
    },
    TSDeclareFunction(path) {
      record(path, path.node.id?.name ?? '');
    },
  });
  return names;
}

type IPositions = ReadonlyMap<string, ReadonlySet<number>>;
// The target's `box`, kept as a parameter so this file imports nothing of hooks.ts
type IBox = (getter: ArrowFunctionExpression) => Expression;

const NO_POSITIONS: ReadonlySet<number> = new Set();
const PARAM_KIND = 'param';

// A ref is one holder object, and the rest of these hand no value back
const INERT_HOOKS: ReadonlySet<string> = new Set<IReactApi>([
  REACT_API.useRef,
  REACT_API.useCallback,
  REACT_API.useId,
  REACT_API.useEffect,
  REACT_API.useLayoutEffect,
]);

// Set once per package, before any file of it is ported, because a call and its callee sit apart
const NO_REST: ReadonlyMap<string, number> = new Map();
const restByPositions = new WeakMap<IPositions, ReadonlyMap<string, number>>();
let positionsByHook: IPositions = new Map();
let restByHook: ReadonlyMap<string, number> = NO_REST;

export function setReactiveParams(positions: IPositions): void {
  positionsByHook = positions;
  restByHook = restByPositions.get(positions) ?? NO_REST;
}

export const reactiveParamsOf = (hook: string): ReadonlySet<number> =>
  positionsByHook.get(hook) ?? NO_POSITIONS;

// The rest parameter index of a hook when that rest parameter is read over time
export function reactiveRestOf(hook: string): number | undefined {
  const index = restByHook.get(hook);
  return index !== undefined && reactiveParamsOf(hook).has(index)
    ? index
    : undefined;
}

function hookCallName({ callee }: CallExpression): string | null {
  if (t.isIdentifier(callee)) return callee.name;
  return t.isMemberExpression(callee) && t.isIdentifier(callee.property)
    ? callee.property.name
    : null;
}

function isReactiveHookCall(call: CallExpression): boolean {
  const name = hookCallName(call);
  return name !== null && isHookName(name) && !INERT_HOOKS.has(name);
}

function holdsReactiveHookCall(node: NodePath): boolean {
  let isFound = node.isCallExpression() && isReactiveHookCall(node.node);
  node.traverse({
    CallExpression(call) {
      if (isReactiveHookCall(call.node)) isFound = true;
    },
  });
  return isFound;
}

function ownerName(owner: NodePath): string | null {
  const named = owner.isFunctionDeclaration()
    ? owner.node
    : owner.parentPath?.node;
  const id =
    t.isFunctionDeclaration(named) || t.isVariableDeclarator(named)
      ? named.id
      : null;
  return t.isIdentifier(id) ? id.name : null;
}

// A component is a function under a capital name, and what it is handed changes between renders
function isComponentProp({ kind, scope }: Binding): boolean {
  const name = ownerName(scope.path);
  return kind === PARAM_KIND && name !== null && /^[A-Z]/.test(name);
}

// Whether a value changes over time: made from a hook's result or a component's prop
function isMadeByHook(node: NodePath, seen: Set<Binding>): boolean {
  let isMade = false;
  const visit = (id: NodePath<Identifier>): void => {
    if (!id.isReferencedIdentifier()) return;
    const binding = id.scope.getBinding(id.node.name);
    if (binding === undefined || seen.has(binding)) return;
    seen.add(binding);
    if (isComponentProp(binding)) isMade = true;
    if (binding.kind === PARAM_KIND || !binding.path.isVariableDeclarator())
      return;
    const init = binding.path.get('init');
    if (
      init.isExpression() &&
      (holdsReactiveHookCall(init) || isMadeByHook(init, seen))
    )
      isMade = true;
  };
  if (node.isIdentifier()) visit(node);
  node.traverse({ Identifier: visit });
  return isMade;
}

const isFunctionInit = (
  init: NodePath<Expression | null | undefined>,
): boolean => init.isArrowFunctionExpression() || init.isFunctionExpression();

type IPosition = { hook: string; index: number };

class HookInputs {
  readonly declared = new Set<string>();
  readonly found = new Map<string, Set<number>>();
  readonly restIndices = new Map<string, number>();
  private params = new WeakMap<Node, IPosition>();
  private forwarded = new Map<string, IPosition[]>();
  private pending: IPosition[] = [];

  declare(hook: string, fn: Node | null | undefined): void {
    if (!t.isFunction(fn)) return;
    this.declared.add(hook);
    fn.params.forEach((param, index) => {
      this.params.set(param, { hook, index });
      if (t.isRestElement(param)) this.restIndices.set(hook, index);
    });
    for (const { index } of renderChecksIn(fn))
      this.pending.push({ hook, index });
  }

  argument(path: NodePath, target: IPosition): void {
    const seen = new Set<Binding>();
    if (isMadeByHook(path, seen)) {
      this.pending.push(target);
      return;
    }
    for (const binding of seen) {
      const source = this.params.get(binding.path.node);
      if (!source) continue;
      const key = `${source.hook}:${source.index}`;
      const calls = this.forwarded.get(key) ?? [];
      calls.push(target);
      this.forwarded.set(key, calls);
    }
  }

  private normalize({ hook, index }: IPosition): IPosition {
    const rest = this.restIndices.get(hook);
    return rest !== undefined && index >= rest
      ? { hook, index: rest }
      : { hook, index };
  }

  // Follow each reactive position once, even when hooks forward to each other
  resolve(): void {
    for (const raw of this.pending) {
      const { hook, index } = this.normalize(raw);
      const indices = this.found.get(hook) ?? new Set<number>();
      if (indices.has(index)) continue;
      this.found.set(hook, indices.add(index));
      const calls = this.forwarded.get(`${hook}:${index}`);
      if (calls) this.pending.push(...calls);
    }
  }
}

// The parameter positions of each hook this package declares that a call hands a made value
export function reactiveParamsIn(files: readonly string[]): IPositions {
  const inputs = new HookInputs();
  const callbacks = new HookCallbacks();
  const stores = new StoreFactories();
  for (const file of files) {
    traverse(parseFile(file), {
      Program(path) {
        classifyReanimatedHooks(path);
      },
      FunctionDeclaration({ node }) {
        stores.record(node);
        if (node.id && isHookName(node.id.name)) {
          inputs.declare(node.id.name, node);
          callbacks.declare(node.id.name, node);
        }
      },
      VariableDeclarator(path) {
        stores.hook(path.node);
        const { id, init } = path.node;
        if (
          t.isIdentifier(id) &&
          isHookName(id.name) &&
          isFunctionInit(path.get('init'))
        ) {
          inputs.declare(id.name, init);
          callbacks.declare(id.name, path.node);
        }
      },
      CallExpression(path) {
        const { callee } = path.node;
        if (!t.isIdentifier(callee) || !isHookName(callee.name)) return;
        path.get('arguments').forEach((argument, index) => {
          inputs.argument(argument, { hook: callee.name, index });
          callbacks.argument(callee.name, index, argument.node);
        });
      },
    });
  }
  inputs.resolve();
  const { found, declared, restIndices } = inputs;
  stores.resolve(found, declared);
  callbacks.resolve(found);
  const result = new Map([...found].filter(([name]) => declared.has(name)));
  restByPositions.set(result, restIndices);
  return result;
}

function isReactiveGetterCall(
  callee: Identifier,
  scope: Scope,
  kept: ReadonlySet<Node>,
): boolean {
  const binding = scope.getBinding(callee.name);
  // Hoisted hooks reserve a uid before Babel sees the declaration
  if (!binding)
    return scope.hasUid(callee.name) && isHookName(callee.name.slice(1));
  if (kept.has(binding.path.node) || callsHook(binding)) return true;
  const owner = binding.scope.path;
  if (
    binding.kind !== PARAM_KIND ||
    !owner.isFunction() ||
    !t.isFunctionParameter(binding.path.node)
  )
    return false;
  const hook = ownerName(owner);
  const index = owner.node.params.indexOf(binding.path.node);
  if (hook === null || index < 0) return false;
  const rest = reactiveRestOf(hook);
  return (
    reactiveParamsOf(hook).has(index) || (rest !== undefined && index >= rest)
  );
}

// What a local holds where it is read: its value, or the member of the pattern it is taken from
function localValue(binding: Binding, kept: ReadonlySet<Node>): Expression {
  const declarator = binding.path;
  const { name } = binding.identifier;
  if (!declarator.isVariableDeclarator() || binding.kind !== 'const')
    return refuse(`hook argument ${name} is not a plain const`);
  const { id, init } = declarator.node;
  if (!init) return refuse(`hook argument ${name} has no value`);
  if (t.isIdentifier(id)) return t.cloneNode(init);
  if (
    t.isObjectPattern(id) &&
    !isSimpleSource(init, callee =>
      isReactiveGetterCall(callee, binding.scope, kept),
    )
  )
    return refuse(`hook argument ${name} is taken from a shape with no rule`);
  const resolved = t.isLVal(id)
    ? resolvePattern(id, t.cloneNode(init), name, binding.scope)
    : null;
  if (resolved) return resolved;
  return refuse(`hook argument ${name} is taken from a shape with no rule`);
}

// The locals an argument moved into its getter, and the ones a hook made, which stay where they are
// A hook's result moved into a getter would be made again there, a second memo or a second effect
export type IInlining = { inlined: Set<NodePath>; kept: ReadonlySet<Node> };

function callsHook(binding: Binding): boolean {
  const init = binding.path.isVariableDeclarator()
    ? binding.path.get('init')
    : null;
  return init !== null && init.isExpression() && holdsReactiveHookCall(init);
}

// The consts an argument was made from move into the getter that reads it
function inlineLocals(
  boxed: NodePath,
  scope: Scope,
  inlining: IInlining,
): void {
  boxed.traverse({
    Identifier(id) {
      if (!id.isReferencedIdentifier()) return;
      const binding = id.scope.getBinding(id.node.name);
      if (binding?.scope !== scope || binding.kind === PARAM_KIND) return;
      if (!binding.path.isVariableDeclarator() || callsHook(binding)) return;
      if (inlining.kept.has(binding.path.node)) return;
      inlining.inlined.add(binding.path);
      const parent = id.parentPath;
      if (
        parent?.isObjectProperty() &&
        parent.node.shorthand &&
        parent.node.value === id.node
      )
        parent.node.shorthand = false;
      id.replaceWith(localValue(binding, inlining.kept));
    },
  });
}

// Spread forwarding is kept apart so `boxHookArguments` stays readable
function boxSpreadArgument(
  argument: NodePath<SpreadElement>,
  scope: Scope,
  wrap: IBox,
  inlining: IInlining,
): void {
  const spreadArg = argument.get('argument');
  const binding = spreadArg.isIdentifier()
    ? scope.getBinding(spreadArg.node.name)
    : undefined;
  const hook =
    binding?.kind === PARAM_KIND && binding.path.isRestElement()
      ? ownerName(binding.scope.path)
      : null;
  if (hook !== null && reactiveRestOf(hook) !== undefined) return;
  const item = scope.generateUidIdentifier('item');
  const [mapped] = spreadArg.replaceWith(
    t.callExpression(t.memberExpression(spreadArg.node, t.identifier('map')), [
      t.arrowFunctionExpression(
        [item],
        wrap(t.arrowFunctionExpression([], t.identifier(item.name))),
      ),
    ]),
  );
  inlineLocals(mapped, scope, inlining);
}

// Each argument at a position the callee reads over time becomes a getter of its value
export function boxHookArguments(
  call: NodePath<CallExpression>,
  scope: Scope,
  box: IBox,
  inlining: IInlining,
): void {
  const { callee } = call.node;
  if (!t.isIdentifier(callee)) return;
  const positions = reactiveParamsOf(callee.name);
  const callbacks = inlineCallbacks(positions);
  const rest = reactiveRestOf(callee.name);
  call.get('arguments').forEach((argument, index) => {
    if (
      callbacks?.has(index) &&
      (argument.isArrowFunctionExpression() || argument.isFunctionExpression())
    ) {
      inlineLocals(argument, scope, inlining);
      return;
    }
    if (isReanimatedHook(call.node)) return;
    const isRest = rest !== undefined && index >= rest;
    if (!positions.has(index) && !isRest) return;
    const wrap = storeArgumentBox(callee.name) ?? box;
    if (argument.isSpreadElement() && isRest) {
      boxSpreadArgument(argument, scope, wrap, inlining);
      return;
    }
    if (!argument.isExpression())
      return refuse(`${callee.name} spread argument`);
    const [boxed] = argument.replaceWith(
      wrap(t.arrowFunctionExpression([], argument.node)),
    );
    inlineLocals(boxed, scope, inlining);
  });
}

// A local the argument moved into its getter is dropped once nothing reads it any more
// Dropping one can free the locals it read, so the walk repeats until nothing more goes
export function dropInlinedLocals(
  scope: Scope,
  inlined: ReadonlySet<NodePath>,
): void {
  let isDropped = true;
  while (isDropped) {
    isDropped = false;
    scope.crawl();
    for (const declarator of inlined) {
      if (!declarator.isVariableDeclarator() || declarator.removed) continue;
      if (isPatternUnused(declarator.node.id, scope)) {
        declarator.remove();
        isDropped = true;
        continue;
      }
      if (
        t.isObjectPattern(declarator.node.id) &&
        pruneObjectPattern(declarator.node.id, scope)
      )
        isDropped = true;
    }
  }
}
