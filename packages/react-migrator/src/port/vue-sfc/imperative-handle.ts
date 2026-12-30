// `useImperativeHandle` as a plain `const handle`, which each target then hands to its caller
import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  BlockStatement,
  CallExpression,
  Expression,
  Function as IFunction,
  FunctionExpression,
  ObjectExpression,
  ObjectMethod,
  Statement,
  TSType,
} from '@babel/types';
import { babelTypes as t, someNode } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { REACT_API, isFunctionValue } from '../react-shapes.ts';
import { guardedHandleMethod } from './guarded-handle.ts';
import { handleType } from './handle-type.ts';
import { hookNameOf } from './hooks.ts';
import type { IHookRules } from './hooks.ts';
import { namesIn } from './memo-deps.ts';
import { NODE_METHODS, mountedHandleStatements } from './mounted-handle.ts';

// `named` holds, by key, the local function a member is only the name of
export type IHandle = {
  name: string;
  keys: string[];
  named: ReadonlyMap<string, string>;
  type: TSType | null;
  getters?: ReadonlySet<string>;
  isMounted?: boolean;
};

// The functions a body declares under a name, `useCallback` ones included
function localFunctions(
  body: BlockStatement,
  rules: IHookRules,
): ReadonlySet<string> {
  const bound = body.body
    .flatMap(each =>
      t.isVariableDeclaration(each, { kind: 'const' }) ? each.declarations : [],
    )
    .filter(({ init }) => {
      const isCallback =
        t.isCallExpression(init) &&
        hookNameOf(init, rules) === REACT_API.useCallback;
      return isCallback || isFunctionValue(init);
    })
    .map(({ id }) => id);
  const hoisted = body.body.map(each =>
    t.isFunctionDeclaration(each) ? each.id : null,
  );
  return new Set(
    [...bound, ...hoisted].flatMap(id => (t.isIdentifier(id) ? [id.name] : [])),
  );
}

type IMethod = ArrowFunctionExpression | FunctionExpression | ObjectMethod;

// Moves into one method the `const` steps it reads, last first so a step brings what it is made of
function sinkSteps(
  method: IMethod,
  steps: Statement[],
  taken: Set<Statement>,
): void {
  const wanted = namesIn(method.body);
  const needed = [...steps].reverse().filter(step => {
    const isRead = Object.keys(t.getBindingIdentifiers(step)).some(name =>
      wanted.has(name),
    );
    if (isRead) for (const name of namesIn(step)) wanted.add(name);
    return isRead;
  });
  if (needed.length === 0) return;
  for (const step of needed) taken.add(step);
  const body = t.isBlockStatement(method.body)
    ? method.body.body
    : [t.returnStatement(method.body)];
  const own = needed.reverse().map(step => t.cloneNode(step));
  method.body = t.blockStatement([...own, ...body]);
}

// `{ const a = x; return { m: () => a } }` reads `a` when `m` runs. Null where a step is no `const`
// or no method reads it, since that step does something of its own
function returnedObject(block: BlockStatement): ObjectExpression | null {
  const steps = block.body.slice(0, -1);
  const last = block.body.at(-1);
  const object = t.isReturnStatement(last) ? last.argument : null;
  const isPlain = steps.every(step =>
    t.isVariableDeclaration(step, { kind: 'const' }),
  );
  if (!isPlain || !t.isObjectExpression(object)) return null;
  const taken = new Set<Statement>();
  for (const property of object.properties) {
    const value = t.isObjectProperty(property) ? property.value : property;
    if (isFunctionValue(value) || t.isObjectMethod(value))
      sinkSteps(value, steps, taken);
  }
  return taken.size === steps.length ? object : null;
}

// Only closures may be built once: React rebuilds a handle, a setup that runs once does not
const GETTER_KIND = 'get';
const CONST_KIND = 'const';

function handleMemberKey(
  property: ObjectExpression['properties'][number],
  functions: ReadonlySet<string>,
  named: Map<string, string>,
  getters: Set<string>,
): string {
  if (t.isSpreadElement(property) || !t.isIdentifier(property.key))
    return refuse('useImperativeHandle member that is no method: no rule');
  const name = property.key.name;
  if (t.isObjectMethod(property)) {
    if (property.kind === GETTER_KIND) {
      getters.add(name);
      return name;
    }
    if (property.kind === 'method') return name;
  }
  const value = t.isObjectProperty(property) ? property.value : null;
  if (t.isIdentifier(value) && functions.has(value.name)) {
    named.set(name, value.name);
    return name;
  }
  if (isFunctionValue(value)) return name;
  return refuse('useImperativeHandle member that is no method: no rule');
}

function closuresOf(
  call: CallExpression,
  functions: ReadonlySet<string>,
  statement: NodePath<Statement>,
  allowsIdentifier: boolean,
): {
  object: Expression;
  keys: string[];
  named: ReadonlyMap<string, string>;
  getters: ReadonlySet<string>;
} {
  const [, factory] = call.arguments;
  const made = isFunctionValue(factory) ? factory.body : null;
  const object = t.isBlockStatement(made) ? returnedObject(made) : made;
  if (
    allowsIdentifier &&
    t.isIdentifier(object) &&
    statement.scope.getBinding(object.name)?.kind === CONST_KIND
  ) {
    return { object, keys: [], named: new Map(), getters: new Set() };
  }
  if (!t.isObjectExpression(object)) {
    return refuse(
      'useImperativeHandle factory that computes before it returns: no rule',
    );
  }
  const named = new Map<string, string>();
  const getters = new Set<string>();
  const keys = object.properties.map(property =>
    handleMemberKey(property, functions, named, getters),
  );
  return { object, keys, named, getters };
}

// The caller's rules, and the statements that give the handle to the component's own caller
// `isKept`: the target reads the handle itself, so the object stays though no statement names it
export type IHandleTarget = {
  rules: IHookRules;
  handOut: (handle: IHandle) => Statement[];
  handOutFactory?: (factory: Expression, call: CallExpression) => Statement[];
  attachedRoot?: string | null;
  usesDerivedExports?: boolean;
  isKept?: boolean;
};

type IInstanceFactory = {
  factory: ArrowFunctionExpression | FunctionExpression;
  target: Expression;
  additions: ObjectExpression;
  assignment: CallExpression;
};

function nativeHandleFactory(
  call: CallExpression,
  statement: NodePath<Statement>,
): IInstanceFactory | null {
  const [, factory] = call.arguments;
  if (
    !isFunctionValue(factory) ||
    factory.async ||
    statement.scope.getBinding('Object')
  )
    return null;
  const { body } = factory;
  const last = t.isBlockStatement(body)
    ? body.body.at(-1)
    : t.returnStatement(body);
  if (!t.isReturnStatement(last) || !t.isCallExpression(last.argument))
    return null;
  const {
    callee,
    arguments: [target, additions],
  } = last.argument;
  if (!t.isMemberExpression(callee, { computed: false })) return null;
  const isAssign =
    t.isIdentifier(callee.object, { name: 'Object' }) &&
    t.isIdentifier(callee.property, { name: 'assign' });
  if (!isAssign || !t.isExpression(target) || !t.isObjectExpression(additions))
    return null;
  return { factory, target, additions, assignment: last.argument };
}

// A Vue template ref can delegate to a confirmed root node once its local ref is filled
function readsAttachedRoot(
  { factory, target }: IInstanceFactory,
  root: string,
): boolean {
  const { body } = factory;
  let value = target;
  if (t.isIdentifier(target) && t.isBlockStatement(body)) {
    const bindings = body.body.flatMap(step =>
      t.isVariableDeclaration(step, { kind: 'const' }) ? step.declarations : [],
    );
    const match = bindings.find(({ id }) =>
      t.isIdentifier(id, { name: target.name }),
    );
    value = match?.init ?? value;
  }
  return (
    t.isMemberExpression(value, { computed: false }) &&
    t.isIdentifier(value.object, { name: root }) &&
    t.isIdentifier(value.property, { name: 'current' })
  );
}

type IFactorySite = {
  statement: NodePath<Statement>;
  call: CallExpression;
  name: string;
  type: TSType | null;
};

function attachedKeys(
  instance: IInstanceFactory | null,
  root?: string | null,
): string[] | null {
  if (!instance || !root || instance.assignment.arguments.length !== 2)
    return null;
  if (!readsAttachedRoot(instance, root)) return null;
  const { properties } = instance.additions;
  const written = properties.flatMap(property => {
    if (t.isSpreadElement(property) || property.computed) return [];
    if (t.isIdentifier(property.key)) return [property.key.name];
    return t.isStringLiteral(property.key) ? [property.key.value] : [];
  });
  return written.length === properties.length ? written : null;
}

function declareInstanceHandle(
  { statement, call, name, type }: IFactorySite,
  target: IHandleTarget,
): IHandle | null {
  const { handOutFactory, attachedRoot, rules, handOut } = target;
  const [, factory] = call.arguments;
  if (!isFunctionValue(factory) || factory.async) return null;
  const guarded = t.isBlockStatement(factory.body)
    ? guardedHandleMethod(factory.body)
    : null;
  const instance = nativeHandleFactory(call, statement);
  if (!guarded && !instance) return null;
  if (handOutFactory) {
    statement.replaceWithMultiple(handOutFactory(factory, call));
    return {
      name,
      keys: [],
      named: new Map(),
      type: type && t.tsUnionType([type, t.tsNullKeyword()]),
    };
  }
  const written = guarded ? [guarded] : attachedKeys(instance, attachedRoot);
  if (!written) return null;
  const keys = [...new Set([...NODE_METHODS, ...written])];
  const { usesDerivedExports } = target;
  if (usesDerivedExports && keys.some(key => !t.isValidIdentifier(key)))
    return null;
  const { setup, named } = mountedHandleStatements(
    statement,
    { factory, call, name, keys, usesDerivedExports },
    rules,
  );
  const handle = { name, keys, named, type, isMounted: true };
  statement.replaceWithMultiple([...setup, ...handOut(handle)]);
  return handle;
}

function decollideExports(
  statements: Statement[],
  scope: NodePath<Statement>['scope'],
): Statement[] {
  return statements.flatMap(each => {
    if (
      !t.isExportNamedDeclaration(each) ||
      !t.isVariableDeclaration(each.declaration) ||
      each.declaration.declarations.length !== 1
    )
      return [each];
    const [decl] = each.declaration.declarations;
    if (!t.isIdentifier(decl.id) || !scope.hasBinding(decl.id.name))
      return [each];
    const alias = scope.generateUidIdentifier(decl.id.name);
    const local = t.variableDeclaration(each.declaration.kind, [
      t.variableDeclarator(alias, decl.init),
    ]);
    const exported = t.exportNamedDeclaration(null, [
      t.exportSpecifier(t.identifier(alias.name), t.identifier(decl.id.name)),
    ]);
    return [local, exported];
  });
}

// A target that exports each name leaves the plain object unused, which tsc refuses
function declareClosureHandle(
  site: IFactorySite,
  body: BlockStatement,
  target: IHandleTarget,
): IHandle {
  const { statement, call, name, type } = site;
  const { rules, handOut, isKept } = target;
  const { object, keys, named, getters } = closuresOf(
    call,
    localFunctions(body, rules),
    statement,
    !target.usesDerivedExports,
  );
  const id = t.identifier(name);
  if (type !== null) id.typeAnnotation = t.tsTypeAnnotation(type);
  const handle = { name, keys, named, type, getters };
  const declared = t.variableDeclaration('const', [
    t.variableDeclarator(id, object),
  ]);
  const given = decollideExports(handOut(handle), statement.scope);
  const isRead = given.some(each =>
    someNode(each, node => t.isIdentifier(node, { name })),
  );
  statement.replaceWithMultiple(
    isRead || isKept ? [declared, ...given] : given,
  );
  return handle;
}

// Runs before the hooks are rewritten, so a read inside a method is rewritten with the rest.
// The handle takes the forwarded ref, so `props` lets it go and no element has to carry it
export function declareHandle(
  fn: NodePath<IFunction>,
  body: NodePath<BlockStatement>,
  props: { refName: string | null },
  target: IHandleTarget,
): IHandle | null {
  const { rules } = target;
  const statement = body.get('body').find(each => {
    const call = each.isExpressionStatement() ? each.node.expression : null;
    return (
      t.isCallExpression(call) &&
      hookNameOf(call, rules) === REACT_API.useImperativeHandle
    );
  });
  const call = statement?.isExpressionStatement()
    ? statement.node.expression
    : null;
  if (!statement || !t.isCallExpression(call)) return null;
  if (
    !t.isIdentifier(call.arguments[0], { name: props.refName ?? undefined })
  ) {
    return refuse(
      'useImperativeHandle over a ref the component does not forward',
    );
  }
  const type = handleType(fn, call, props.refName);
  const id = body.scope.generateUidIdentifier('handle');
  id.name = body.scope.hasOwnBinding('handle') ? id.name : 'handle';
  const mounted = declareInstanceHandle(
    { statement, call, name: id.name, type },
    target,
  );
  if (mounted) {
    props.refName = null;
    return mounted;
  }
  const handle = declareClosureHandle(
    { statement, call, name: id.name, type },
    body.node,
    target,
  );
  props.refName = null;
  return handle;
}
