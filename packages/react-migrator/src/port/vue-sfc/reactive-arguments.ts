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
  TSDeclareFunction,
} from '@babel/types';
import { babelTypes as t, parseFile, traverse } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { isLocalTypeReference } from '../open-types.ts';
import { REACT_API, isHookName } from '../react-shapes.ts';
import type { IReactApi } from '../react-shapes.ts';
import { renderChecksIn } from './render-checks.ts';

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
            !t.isIdentifier(typeName) ||
            isLocalTypeReference(reference.get('typeName'))
          )
            return;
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
let positionsByHook: IPositions = new Map();

export function setReactiveParams(positions: IPositions): void {
  positionsByHook = positions;
}

export const reactiveParamsOf = (hook: string): ReadonlySet<number> =>
  positionsByHook.get(hook) ?? NO_POSITIONS;

function hookCallName(call: CallExpression): string | null {
  const { callee } = call;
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

// A component is a function under a capital name, and what it is handed changes between renders
function isComponentProp({ kind, scope }: Binding): boolean {
  const owner = scope.path;
  const named = owner.isFunctionDeclaration()
    ? owner.node
    : owner.parentPath?.node;
  const id =
    t.isFunctionDeclaration(named) || t.isVariableDeclarator(named)
      ? named.id
      : null;
  return kind === PARAM_KIND && t.isIdentifier(id) && /^[A-Z]/.test(id.name);
}

// Whether a value changes over time: made from a hook's result or a component's prop
function isMadeByHook(node: NodePath, seen: Set<Binding>): boolean {
  let isMade = false;
  const visit = (id: NodePath<Identifier>): void => {
    if (!id.isReferencedIdentifier()) return;
    const binding = id.scope.getBinding(id.node.name);
    if (binding === undefined || seen.has(binding)) return;
    if (isComponentProp(binding)) isMade = true;
    if (binding.kind === PARAM_KIND) return;
    seen.add(binding);
    if (!binding.path.isVariableDeclarator()) return;
    const init = binding.path.get('init');
    if (
      init.isExpression() &&
      (holdsReactiveHookCall(init) || isMadeByHook(init, seen))
    ) {
      isMade = true;
    }
  };
  if (node.isIdentifier()) visit(node);
  node.traverse({ Identifier: visit });
  return isMade;
}

const isFunctionInit = (
  init: NodePath<Expression | null | undefined>,
): boolean => init.isArrowFunctionExpression() || init.isFunctionExpression();

// The parameter positions of each hook this package declares that a call hands a made value
export function reactiveParamsIn(files: readonly string[]): IPositions {
  const declared = new Set<string>();
  const found = new Map<string, Set<number>>();
  const read = (hook: string, index: number) =>
    found.set(hook, (found.get(hook) ?? new Set()).add(index));
  // A parameter the hook checks for a change is read over time whatever it is handed
  const declare = (hook: string, fn: Node | null | undefined) => {
    declared.add(hook);
    if (t.isFunction(fn))
      for (const { index } of renderChecksIn(fn)) read(hook, index);
  };
  for (const file of files) {
    traverse(parseFile(file), {
      FunctionDeclaration({ node }) {
        if (node.id && isHookName(node.id.name)) declare(node.id.name, node);
      },
      VariableDeclarator(path) {
        const { id, init } = path.node;
        if (
          t.isIdentifier(id) &&
          isHookName(id.name) &&
          isFunctionInit(path.get('init'))
        ) {
          declare(id.name, init);
        }
      },
      CallExpression(path) {
        const { callee } = path.node;
        if (!t.isIdentifier(callee) || !isHookName(callee.name)) return;
        path.get('arguments').forEach((argument, index) => {
          if (isMadeByHook(argument, new Set())) read(callee.name, index);
        });
      },
    });
  }
  return new Map([...found].filter(([name]) => declared.has(name)));
}

// What a local holds where it is read: its value, or the element of the tuple it is taken from
function localValue(binding: Binding): Expression {
  const declarator = binding.path;
  const { name } = binding.identifier;
  if (!declarator.isVariableDeclarator() || binding.kind !== 'const') {
    return refuse(`hook argument ${name} is not a plain const`);
  }
  const { id, init } = declarator.node;
  if (!init) return refuse(`hook argument ${name} has no value`);
  if (t.isIdentifier(id)) return t.cloneNode(init);
  const index = t.isArrayPattern(id)
    ? id.elements.findIndex(each => t.isIdentifier(each, { name }))
    : -1;
  if (index < 0)
    return refuse(`hook argument ${name} is taken from a shape with no rule`);
  return t.memberExpression(t.cloneNode(init), t.numericLiteral(index), true);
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
      id.replaceWith(localValue(binding));
    },
  });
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
  call.get('arguments').forEach((argument, index) => {
    if (!positions.has(index)) return;
    if (!argument.isExpression())
      return refuse(`${callee.name} spread argument`);
    const [boxed] = argument.replaceWith(
      box(t.arrowFunctionExpression([], argument.node)),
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
      const names = Object.keys(declarator.getBindingIdentifiers());
      if (!names.every(name => scope.getBinding(name)?.referenced === false))
        continue;
      declarator.remove();
      isDropped = true;
    }
  }
}
