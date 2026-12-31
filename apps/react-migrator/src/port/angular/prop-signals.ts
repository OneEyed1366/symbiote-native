// The destructured props of a component as signals of `setup`, and the reads of them in its body
import type { NodePath } from '@babel/traverse';
import type {
  Expression,
  Function as IFunction,
  Node,
  Program,
  Statement,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { shorthandProperty } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { snapshotReads } from '../pair-reactivity.ts';
import { boundName, propKey } from '../vue-sfc/component.ts';
import type { IProps } from '../vue-sfc/component.ts';
import { REACT_API, isHookName } from '../react-shapes.ts';
import { PORT_RUNTIME, hookNameOf, replaceReads } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import type { IPropMember } from './prop-names.ts';
import { refreshInputRefs } from './ref-refresh.ts';
import { snapshotGuardedReads } from '../vue-sfc/element-reads.ts';

// The static of the copied base that fails a read of a required input nobody set
const REQUIRED_GUARD = 'required';
const CURRENT = 'current';
// Declarators whose initializer came from `useRef(...)` or `useRef(...).current`, recorded before
// `rewriteComponentHooks` replaces the call with a plain object or unwrapped value
const refInitializers = new WeakSet<VariableDeclarator>();

function recordRefInitializers(
  fn: NodePath<IFunction>,
  rules: IHookRules,
): void {
  const { body } = fn.node;
  if (!t.isBlockStatement(body)) return;
  const declarations = body.body.flatMap(statement =>
    t.isVariableDeclaration(statement) ? statement.declarations : [],
  );
  for (const declarator of declarations) {
    const { init } = declarator;
    const isCurrent =
      t.isMemberExpression(init) &&
      !init.computed &&
      t.isIdentifier(init.property, { name: CURRENT });
    const candidate = isCurrent ? init.object : init;
    if (
      t.isCallExpression(candidate) &&
      hookNameOf(candidate, rules) === REACT_API.useRef
    ) {
      refInitializers.add(declarator);
    }
  }
}

const call = (name: string): Expression =>
  t.callExpression(t.identifier(name), []);
const constant = (name: string, init: Expression): Statement =>
  t.variableDeclaration('const', [
    t.variableDeclarator(t.identifier(name), init),
  ]);

type IPropSource = {
  fn: NodePath<IFunction>;
  props: IProps;
  // The name of the signal `setup` takes
  source: string;
  rules: IHookRules;
  inputs: IPropMember[];
  // The class the component extends, which holds the guard of a required input
  base: string;
};

// Destructure once so signals share the same default values
function splitInputs(props: IProps, source: string, names: string[]) {
  const rest =
    props.restName === null
      ? []
      : [t.restElement(t.identifier(props.restName))];
  const pattern = t.objectPattern([...props.kept, ...rest]);
  const split = t.blockStatement([
    t.variableDeclaration('const', [
      t.variableDeclarator(pattern, call(source)),
    ]),
    t.returnStatement(
      t.objectExpression(names.map(name => shorthandProperty(name))),
    ),
  ]);
  return split;
}

type IPropSignalOptions = {
  bound: string;
  keyOf: Map<string, string>;
  required: Set<string>;
  guard: Expression;
  nullGuarded: unknown;
  derived: (body: Expression) => Expression;
};

function signalForProp(name: string, options: IPropSignalOptions): Statement {
  const { bound, keyOf, required, guard, nullGuarded, derived } = options;
  const read = t.memberExpression(call(bound), t.identifier(name));
  const key = keyOf.get(name);
  if (key === undefined || !required.has(key) || name === nullGuarded)
    return constant(name, derived(read));
  return constant(
    name,
    derived(t.callExpression(t.cloneNode(guard), [read, t.stringLiteral(key)])),
  );
}

// In Angular `setup`, destructured props become `Signal<T>`, so `typeof prop` must unwrap it
function unwrapSignalTypeQueries(
  fn: NodePath<IFunction>,
  names: readonly string[],
): void {
  const nameSet = new Set(names);
  fn.traverse({
    TSTypeQuery(path) {
      if (
        !t.isIdentifier(path.node.exprName) ||
        !nameSet.has(path.node.exprName.name)
      ) {
        return;
      }
      const name = path.node.exprName.name;
      if (path.scope.getBinding(name) !== fn.scope.getBinding(name)) return;
      path.replaceWith(
        t.tsTypeReference(
          t.identifier('ReturnType'),
          t.tsTypeParameterInstantiation([t.cloneNode(path.node)]),
        ),
      );
      path.skip();
    },
  });
}

function snapshotPropReads(fn: NodePath<IFunction>, names: string[]): void {
  unwrapSignalTypeQueries(fn, names);
  for (const name of names) {
    const read = () => call(name);
    snapshotGuardedReads(fn.scope, name, read, () =>
      replaceReads(fn.scope, name, read),
    );
  }
}

export function propSignals({
  fn,
  props,
  source,
  rules,
  inputs,
  base,
}: IPropSource) {
  recordRefInitializers(fn, rules);
  const keyOf = new Map(
    props.kept.flatMap(each =>
      t.isObjectProperty(each)
        ? [[boundName(each), propKey(each)] as const]
        : [],
    ),
  );
  const names = [...keyOf.keys()];
  if (props.restName !== null) names.push(props.restName);
  if (names.length === 0) return { names, statements: [] };
  refreshInputRefs(fn, names, rules);
  snapshotPropReads(fn, names);
  const derived = (
    body: Parameters<typeof t.arrowFunctionExpression>[1],
  ): Expression => rules.reactivity.derive(t.arrowFunctionExpression([], body));
  const bound = fn.scope.generateUid('bound');
  const required = new Set(
    inputs.filter(each => each.isRequired).map(each => each.name),
  );
  const guard = t.memberExpression(
    t.identifier(base),
    t.identifier(REQUIRED_GUARD),
  );
  const nullGuarded = fn.node.extra?.nullGuardedInput;
  const options: IPropSignalOptions = {
    bound,
    keyOf,
    required,
    guard,
    nullGuarded,
    derived,
  };
  fn.scope.crawl();
  const used = names.filter(
    name => fn.scope.getBinding(name)?.referenced === true,
  );
  if (used.length === 0) return { names: used, statements: [] };
  const each = used.map(name => signalForProp(name, options));
  const split = splitInputs(props, source, used);
  return {
    names: used,
    statements: [constant(bound, derived(split)), ...each],
  };
}

const isStateStart = (path: NodePath): boolean =>
  path.isCallExpression() &&
  t.isIdentifier(path.node.callee, { name: PORT_RUNTIME.createState });

const isHookCall = (path: NodePath): boolean =>
  path.isCallExpression() &&
  t.isIdentifier(path.node.callee) &&
  isHookName(path.node.callee.name);

const isHookArgument = (path: NodePath): boolean =>
  path.findParent(isHookCall) !== null;

const isRefInitializer = (path: NodePath): boolean =>
  path.isVariableDeclarator() && refInitializers.has(path.node);

const isAllowedSetupRead = (
  reference: NodePath,
  read: NodePath | null,
): boolean =>
  isHookArgument(reference) ||
  (read !== null && reference.findParent(isRefInitializer) !== null);

// Keep setup-only handle and void reads apart so `startReads` groups state starts
function isDiscardedOrHandleRead(
  reference: NodePath,
  handleName: string | null,
): boolean {
  const discarded = reference.findParent(path =>
    path.isUnaryExpression({ operator: 'void' }),
  );
  if (discarded?.getFunctionParent() === reference.getFunctionParent())
    return true;
  const declaration = reference.findParent(path => path.isVariableDeclarator());
  return Boolean(
    handleName &&
    declaration?.isVariableDeclarator() &&
    t.isIdentifier(declaration.node.id, { name: handleName }),
  );
}
// `setup` runs once, so outside a callback only what starts a state may be read
function startReads(
  fn: NodePath<IFunction>,
  name: string,
  handleName: string | null,
): Map<NodePath, NodePath[]> {
  const byStart = new Map<NodePath, NodePath[]>();
  for (const reference of fn.scope.getBinding(name)?.referencePaths ?? []) {
    if (reference.getFunctionParent() !== fn) continue;
    if (isDiscardedOrHandleRead(reference, handleName)) continue;
    const start = reference.findParent(isStateStart);
    // Every read is `name()` by now, so a name that is not the callee is no read to replace
    const read = reference.key === 'callee' ? reference.parentPath : null;
    // A hook or ref initializer takes the initial value as `setup` runs, like React's first render
    if (!start && isAllowedSetupRead(reference, read)) continue;
    if (!start || !read)
      return refuse(
        `${name} is read once in the body: no rule for a value derived there`,
      );
    byStart.set(start, [...(byStart.get(start) ?? []), read]);
  }
  return byStart;
}

// A start that reads a signal twice takes it into a local, which TypeScript can narrow
export function settleBodyReads(
  fn: NodePath<IFunction>,
  names: readonly string[],
  handleName: string | null = null,
): void {
  fn.scope.crawl();
  for (const name of names) {
    for (const [start, reads] of startReads(fn, name, handleName)) {
      if (reads.length < 2) continue;
      const local = fn.scope.generateUid(name);
      for (const read of reads) read.replaceWith(t.identifier(local));
      const statement =
        start.getStatementParent() ??
        refuse('a state started outside a statement');
      statement.insertBefore(constant(local, call(name)));
    }
  }
}

export function signalParamName(param: Node): string | null {
  if (!t.isIdentifier(param) || !t.isTSTypeAnnotation(param.typeAnnotation)) {
    return null;
  }
  const ann = param.typeAnnotation.typeAnnotation;
  if (
    !t.isTSTypeReference(ann) ||
    !t.isIdentifier(ann.typeName, { name: 'Signal' })
  ) {
    return null;
  }
  return param.name;
}

export function snapshotSignalParamReads(program: NodePath<Program>): void {
  program.traverse({
    FunctionDeclaration(fn) {
      const names = fn.node.params
        .map(signalParamName)
        .filter((name): name is string => name !== null);
      if (names.length === 0) return;
      snapshotReads(fn, names);
    },
  });
}
