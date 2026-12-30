// The members of a React class, and what each one is in the function that takes its place
import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  ClassMethod,
  ClassProperty,
  Expression,
  ImportSpecifier,
  Node,
  Program,
  Statement,
  TSPropertySignature,
} from '@babel/types';
import { babelTypes as t, someNode, traverse } from '../source-graph.ts';
import { shorthandProperty } from './codegen.ts';
import { refuse } from './ledger.ts';
import {
  DISPLAY_NAME,
  REACT_API,
  REACT_MODULE,
  TYPE_ONLY,
  isFunctionValue,
  thisMemberName,
} from './react-shapes.ts';
import type { IReactApi } from './react-shapes.ts';
import { effectOn } from './vue-sfc/render-checks.ts';
import { onceStatements } from './class-constructor.ts';
import { heldElement, typeDelegatedRefs } from './delegated-refs.ts';

export const DEFAULT_PROPS = 'defaultProps';
export const RENDER = 'render';
const CREATE_REF = 'createRef';
const CURRENT = 'current';
const REF = 'ref';
const CONSTRUCTOR: ClassMethod['kind'] = 'constructor';
// React reads or calls these on its own, so none is a method to hand out
const LIFECYCLE = [
  'state',
  'componentDidMount',
  'componentDidUpdate',
  'componentWillUnmount',
  'shouldComponentUpdate',
  'getSnapshotBeforeUpdate',
  'componentDidCatch',
  'componentWillMount',
  'componentWillReceiveProps',
  'componentWillUpdate',
  'UNSAFE_componentWillMount',
  'UNSAFE_componentWillReceiveProps',
  'UNSAFE_componentWillUpdate',
] as const;
type ILifecycle = (typeof LIFECYCLE)[number];
const NO_TWIN: ReadonlySet<string> = new Set<ILifecycle>(LIFECYCLE);
// Those of them that the component of a kept class has a runtime for
const TOLD: ReadonlySet<string> = new Set<ILifecycle>([
  'state',
  'componentDidMount',
  'componentDidUpdate',
  'componentWillUnmount',
]);

const isSpreadDefaults = (node: Node): boolean =>
  isStaticField(node, DEFAULT_PROPS) &&
  t.isObjectExpression(node.value) &&
  node.value.properties.some(each => t.isSpreadElement(each));

const isStaticHelper = (node: Node): boolean => {
  if (t.isClassMethod(node, { static: true, kind: 'method' })) return true;
  if (!t.isClassProperty(node) || !node.static) return false;
  const name = memberName(node);
  return (
    name !== DEFAULT_PROPS &&
    name !== DISPLAY_NAME &&
    isFunctionValue(node.value)
  );
};

export function lifecycleOf(declaration: ClassDeclaration) {
  const { body } = declaration.body;
  const names = body.map(memberName).filter(name => NO_TWIN.has(name));
  // `createRef` has no runtime in a kept class either
  const hasRef = someNode(declaration, each =>
    t.isIdentifier(each, { name: CREATE_REF }),
  );
  const hasConstructorState = someNode(
    declaration,
    each =>
      (t.isAssignmentExpression(each) &&
        thisMemberName(each.left) === 'state') ||
      thisMemberName(each) === 'setState',
  );
  return {
    told: [
      ...names.filter(name => TOLD.has(name)),
      ...(!names.includes('state') && hasConstructorState ? ['state'] : []),
      ...(body.some(isSpreadDefaults) ? [DEFAULT_PROPS] : []),
      ...(body.some(isStaticHelper) ? ['static'] : []),
    ],
    untold: [
      ...names.filter(name => !TOLD.has(name)),
      ...(hasRef ? [CREATE_REF] : []),
    ],
  };
}

type IMemberNode = ClassMethod | ClassProperty;
type IMember = { name: string; local: string; node: IMemberNode };
export type IClassParts = {
  render: NodePath<ClassMethod>;
  defaults: ReadonlyMap<string, Expression>;
  members: { name: string; node: IMemberNode }[];
  onMount: Statement[];
};

const memberName = (node: Node): string =>
  'key' in node && t.isIdentifier(node.key) ? node.key.name : 'of this kind';

// `static defaultProps = defaults` names a value, which goes with the class where only it read
function defaultsOf(
  declaration: NodePath<ClassDeclaration>,
  declared: Expression | null,
): [string, Expression][] {
  let literal = declared;
  const held = t.isIdentifier(literal)
    ? declaration.scope.getBinding(literal.name)
    : undefined;
  if (
    held?.constantViolations.length === 0 &&
    held.path.isVariableDeclarator()
  ) {
    literal = held.path.node.init ?? null;
    if (held.referencePaths.length === 1) held.path.remove();
  }
  const written = t.isObjectExpression(literal)
    ? literal.properties
    : refuse('class component member defaultProps not written out');
  return written.map((each): [string, Expression] =>
    t.isObjectProperty(each) &&
    t.isIdentifier(each.key) &&
    t.isExpression(each.value)
      ? [each.key.name, each.value]
      : refuse(
          'class component member defaultProps with an entry other than `name: value`',
        ),
  );
}

// One test for the two statics a port reads, kept apart so `readClass` stays a flat list of cases
const isStaticField = (node: Node, name: string): node is ClassProperty =>
  t.isClassProperty(node) && node.static && memberName(node) === name;

// An own method or field React does not call is what the lowered function can declare
const ownMemberOf = (
  node: Node,
): { name: string; node: ClassProperty | ClassMethod } | null => {
  const name = memberName(node);
  if (
    t.isClassProperty(node) &&
    node.static &&
    (name === DISPLAY_NAME || (node.value == null && !NO_TWIN.has(name)))
  ) {
    return null;
  }
  const isOwn =
    t.isClassProperty(node) ||
    t.isClassMethod(node, { kind: 'method' }) ||
    t.isClassMethod(node, { kind: 'get' });
  return isOwn && !node.static && !NO_TWIN.has(name)
    ? { name, node }
    : refuse(`class component member ${name} has no rule`);
};

export function readClass(
  declaration: NodePath<ClassDeclaration>,
): IClassParts {
  let declared: Expression | null = t.objectExpression([]);
  let onMount: Statement[] = [];
  let render: NodePath<ClassMethod> | null = null;
  const members: { name: string; node: ClassProperty | ClassMethod }[] = [];
  for (const member of declaration.get('body').get('body')) {
    const { node } = member;
    const once =
      member.isClassMethod() && member.node.kind === CONSTRUCTOR
        ? onceStatements(member, declaration.node)
        : null;
    if (once !== null) {
      onMount = once;
      member.remove();
    } else if (isStaticField(node, DEFAULT_PROPS)) {
      declared = node.value ?? null;
    } else if (
      member.isClassMethod() &&
      !member.node.static &&
      memberName(member.node) === RENDER
    ) {
      render = member;
    } else {
      const own = ownMemberOf(node);
      if (own) members.push(own);
    }
  }
  const defaults = defaultsOf(declaration, declared);
  const drawn = render ?? refuse('class component without a render');
  return { render: drawn, defaults: new Map(defaults), members, onMount };
}

// A member keeps its name unless a prop, the ref or any name around or inside the class has it
function nameMembers(
  declaration: NodePath<ClassDeclaration>,
  members: IClassParts['members'],
): ReadonlyMap<string, IMember> {
  const taken = new Set<string>([REF, 'props']);
  declaration.traverse({
    Scopable(path) {
      for (const name of Object.keys(path.scope.bindings)) taken.add(name);
    },
    MemberExpression({ node }) {
      const { object, property } = node;
      if (!t.isMemberExpression(object) || !t.isThisExpression(object.object))
        return;
      const isOfProps = t.isIdentifier(object.property, { name: 'props' });
      if (isOfProps && t.isIdentifier(property)) taken.add(property.name);
    },
  });
  return new Map(
    members.map(({ name, node }) => {
      const isTaken = taken.has(name) || declaration.scope.hasBinding(name);
      const local = isTaken
        ? declaration.scope.generateUidIdentifier(name).name
        : name;
      return [name, { name, local, node }];
    }),
  );
}

const isGetter = ({ node }: IMember): boolean =>
  t.isClassMethod(node, { kind: 'get' });

const isUninitialisedField = (member: IMember): boolean =>
  t.isClassProperty(member.node) && member.node.value === null;

const isFunctionField = (member: IMember): boolean => {
  if (!isUninitialisedField(member)) return false;
  if (!t.isClassProperty(member.node)) return false;
  const { typeAnnotation: annotation } = member.node;
  return (
    t.isTSTypeAnnotation(annotation) &&
    t.isTSFunctionType(annotation.typeAnnotation)
  );
};

const isCalled = (member: IMember): boolean =>
  !isGetter(member) &&
  (t.isClassMethod(member.node) ||
    isFunctionValue(member.node.value) ||
    isFunctionField(member));

// A field never assigned in the class is filled from outside (e.g. on the prototype), not a ref box
function liveMembers(
  declaration: NodePath<ClassDeclaration>,
  listed: IClassParts['members'],
): { kept: ReadonlyMap<string, IMember>; dropped: IMember[] } {
  const named = nameMembers(declaration, listed);
  const kept: [string, IMember][] = [];
  const dropped: IMember[] = [];
  for (const entry of named) {
    const [, member] = entry;
    const isRead = someNode(
      declaration.node,
      each => thisMemberName(each) === member.name,
    );
    if (isUninitialisedField(member) && !isRead) dropped.push(member);
    else kept.push(entry);
  }
  return { kept: new Map(kept), dropped };
}

// `undefined as never` starts assigned, so a prototype-filled function field needs no box
function bareFieldDeclaration(member: IMember): Statement | null {
  if (!isFunctionField(member) || !t.isClassProperty(member.node)) return null;
  const annotation = member.node.typeAnnotation;
  if (!t.isTSTypeAnnotation(annotation)) return null;
  const id = t.identifier(member.local);
  id.typeAnnotation = t.cloneNode(annotation, true);
  return t.variableDeclaration('let', [
    t.variableDeclarator(
      id,
      t.tsAsExpression(t.identifier('undefined'), t.tsNeverKeyword()),
    ),
  ]);
}

const isHandleMethod = (member: IMember): boolean =>
  t.isClassMethod(member.node) || isFunctionValue(member.node.value);

function survivingNames(
  program: NodePath<Program>,
  skipClass: ClassDeclaration,
  block: Statement,
): Set<string> {
  const names = new Set<string>();
  program.traverse({
    ImportDeclaration: path => path.skip(),
    ClassDeclaration: path => {
      if (path.node === skipClass) path.skip();
    },
    Identifier: path => {
      names.add(path.node.name);
    },
  });
  traverse(t.file(t.program([block])), {
    Identifier: path => {
      names.add(path.node.name);
    },
  });
  return names;
}

function dropDanglingTypeImports(
  declaration: NodePath<ClassDeclaration>,
  parts: IClassParts,
  statements: Statement[],
  dropped: readonly IMember[],
): void {
  if (dropped.length === 0) return;
  const program = declaration.scope.getProgramParent().path;
  if (!program.isProgram()) return;
  const { body: renderBody } = parts.render.node;
  const block = t.blockStatement([
    ...statements,
    ...renderBody.body,
    ...parts.onMount,
  ]);
  const names = survivingNames(program, declaration.node, block);
  const imports: NodePath<ImportSpecifier>[] = [];
  program.traverse({
    ImportSpecifier(path) {
      const parent = path.parentPath.node;
      const isDeclType =
        t.isImportDeclaration(parent) && parent.importKind === TYPE_ONLY;
      if (isDeclType || path.node.importKind === TYPE_ONLY) imports.push(path);
    },
  });
  for (const path of imports) {
    if (!names.has(path.node.local.name)) path.remove();
  }
  for (const stmt of program.get('body')) {
    if (stmt.isImportDeclaration() && stmt.node.specifiers.length === 0)
      stmt.remove();
  }
}

// A getter is called on read; a method and a `createRef` box by name, a field through `.current`
function readOf(member: IMember): Expression {
  if (isGetter(member)) return t.callExpression(t.identifier(member.local), []);
  const value = t.isClassProperty(member.node) ? member.node.value : null;
  const callee = t.isCallExpression(value) ? value.callee : null;
  const factory = t.isMemberExpression(callee) ? callee.property : callee;
  const isNamed =
    isCalled(member) || t.isIdentifier(factory, { name: CREATE_REF });
  const name = t.identifier(member.local);
  return isNamed ? name : t.memberExpression(name, t.identifier(CURRENT));
}

// What a member turns into: a method as a hoisted function, which a field may take, a field as
// a `useRef` box
function declarationOf(member: IMember): Statement {
  const { local, node } = member;
  const declare = (value: Expression) =>
    t.variableDeclaration('const', [
      t.variableDeclarator(t.identifier(local), value),
    ]);
  if (t.isClassMethod(node)) {
    const params = node.params.map(each =>
      t.isTSParameterProperty(each)
        ? refuse('a parameter property has no rule')
        : each,
    );
    const id = t.identifier(local);
    const method = t.functionDeclaration(
      id,
      params,
      node.body,
      false,
      node.async,
    );
    method.returnType = node.returnType;
    method.typeParameters = node.typeParameters;
    return method;
  }
  const { value, typeAnnotation } = node;
  if (value && isFunctionValue(value)) return declare(value);
  const bare = bareFieldDeclaration(member);
  if (bare) return bare;
  const isField = t.isMemberExpression(readOf(member));
  const start = isField
    ? (value ?? t.identifier('undefined'))
    : t.nullLiteral();
  const call = t.callExpression(t.identifier(REACT_API.useRef), [start]);
  const written = t.isTSTypeAnnotation(typeAnnotation)
    ? typeAnnotation.typeAnnotation
    : null;
  const argued = t.isCallExpression(value)
    ? (value.typeParameters?.params[0] ?? null)
    : null;
  const type = isField ? written : (argued ?? heldElement(written));
  if (type && t.isTSType(type))
    call.typeParameters = t.tsTypeParameterInstantiation([type]);
  return declare(call);
}

// The `react` exports the lowered form calls, imported under their own names
function importReact(
  declaration: NodePath<ClassDeclaration>,
  react: Map<string, string>,
  apis: IReactApi[],
): void {
  const missing = apis.filter(api => react.get(api) !== api);
  if (missing.length === 0) return;
  for (const api of missing) {
    if (declaration.scope.hasBinding(api))
      refuse(`${api} is a name of this module already`);
    react.set(api, api);
  }
  const specifiers = missing.map(api =>
    t.importSpecifier(t.identifier(api), t.identifier(api)),
  );
  const program = declaration.scope.getProgramParent().path;
  if (!program.isProgram()) return;
  program.unshiftContainer(
    'body',
    t.importDeclaration(specifiers, t.stringLiteral(REACT_MODULE)),
  );
}

const isPublic = ({ node }: IMember): boolean =>
  node.accessibility !== 'private' && node.accessibility !== 'protected';

// The type of one handle member, read off the method's own signature
function signatureOf({ name, node }: IMember): TSPropertySignature {
  const fn = t.isClassMethod(node) ? node : node.value;
  if (!t.isClassMethod(fn) && !isFunctionValue(fn))
    return refuse(`${name} is no method`);
  const params = fn.params.map((each, index) => {
    if (t.isTSParameterProperty(each))
      return refuse('a parameter property has no rule');
    const target = t.isAssignmentPattern(each) ? each.left : each;
    const annotation =
      'typeAnnotation' in target ? target.typeAnnotation : null;
    const type = t.isTSTypeAnnotation(annotation) ? annotation : null;
    const label = t.isIdentifier(target) ? target.name : `arg${index}`;
    const isRest = t.isRestElement(target);
    const unknown = t.tsUnknownKeyword();
    const param = isRest
      ? t.restElement(t.identifier(label))
      : t.identifier(label);
    param.typeAnnotation =
      type ?? t.tsTypeAnnotation(isRest ? t.tsArrayType(unknown) : unknown);
    const isOptional =
      t.isAssignmentPattern(each) ||
      (t.isIdentifier(target) && target.optional);
    if (t.isIdentifier(param) && isOptional) param.optional = true;
    return param;
  });
  const isValued =
    !t.isBlockStatement(fn.body) ||
    someNode(
      fn.body,
      each => t.isReturnStatement(each) && each.argument !== null,
    );
  const bare = isValued ? t.tsUnknownKeyword() : t.tsVoidKeyword();
  const promised = t.tsTypeReference(
    t.identifier('Promise'),
    t.tsTypeParameterInstantiation([bare]),
  );
  const returned = t.isTSTypeAnnotation(fn.returnType)
    ? fn.returnType
    : t.tsTypeAnnotation(fn.async ? promised : bare);
  const type = t.tsFunctionType(null, params, returned);
  return t.tsPropertySignature(t.identifier(name), t.tsTypeAnnotation(type));
}

// `export type I<Name>Handle`, what a caller types its ref with; none where the name is taken
function exportHandleType(
  declaration: NodePath<ClassDeclaration>,
  methods: IMember[],
): string | null {
  const name = `I${declaration.node.id?.name ?? ''}Handle`;
  const program = declaration.scope.getProgramParent().path;
  if (declaration.scope.hasBinding(name) || !program.isProgram()) return null;
  const literal = t.tsTypeLiteral(methods.map(signatureOf));
  const alias = t.tsTypeAliasDeclaration(t.identifier(name), null, literal);
  program.pushContainer('body', t.exportNamedDeclaration(alias));
  return name;
}

export type ILowered = {
  statements: Statement[];
  ref: { name: string; wrapper: string; type: string | null } | null;
};

// Rewrites each `this.member`, then lists fields, methods and the handle of the public ones
export function lowerMembers(
  declaration: NodePath<ClassDeclaration>,
  parts: IClassParts,
  react: Map<string, string>,
): ILowered {
  const { kept, dropped } = liveMembers(declaration, parts.members);
  const members = kept;
  typeDelegatedRefs(declaration, members);
  declaration.traverse({
    MemberExpression(path) {
      const name = thisMemberName(path.node);
      const member = name && members.get(name);
      if (!member) return;
      const bindMember = path.parentPath;
      const bindCall = bindMember?.parentPath;
      const isSelfBind =
        isCalled(member) &&
        bindMember?.isMemberExpression({ computed: false }) &&
        bindMember.node.object === path.node &&
        t.isIdentifier(bindMember.node.property, { name: 'bind' }) &&
        bindCall?.isCallExpression() &&
        bindCall.node.callee === bindMember.node &&
        bindCall.node.arguments.length === 1 &&
        t.isThisExpression(bindCall.node.arguments[0]);
      if (isSelfBind) bindCall.replaceWith(readOf(member));
      else path.replaceWith(readOf(member));
    },
  });
  const all = [...members.values()];
  const fields = all.filter(member => !isCalled(member) && !isGetter(member));
  const methods = all.filter(isCalled);
  const getters = all.filter(isGetter);
  const ordered = [...fields, ...methods, ...getters];
  const handleMethods = methods.filter(isPublic).filter(isHandleMethod);
  const handed = handleMethods.map(({ name, local }) => {
    const entry = shorthandProperty(name);
    if (local !== name)
      Object.assign(entry, { shorthand: false, value: t.identifier(local) });
    return entry;
  });
  const hasField = fields.length > 0;
  const apis: IReactApi[] = hasField ? [REACT_API.useRef] : [];
  if (handed.length > 0)
    apis.push(REACT_API.useImperativeHandle, REACT_API.forwardRef);
  if (parts.onMount.length > 0) apis.push(REACT_API.useEffect);
  importReact(declaration, react, apis);
  // In the render, where the walk that names the props still reaches it
  const drawn = parts.render.node.body;
  drawn.body.unshift(...parts.onMount.map(each => effectOn(each, [], react)));
  const statements = ordered.map(declarationOf);
  dropDanglingTypeImports(declaration, parts, statements, dropped);
  if (handed.length === 0) return { statements, ref: null };
  const type = exportHandleType(declaration, handleMethods);
  const factory = t.arrowFunctionExpression([], t.objectExpression(handed));
  const call = t.callExpression(t.identifier(REACT_API.useImperativeHandle), [
    t.identifier(REF),
    factory,
  ]);
  statements.push(t.expressionStatement(call));
  return {
    statements,
    ref: { name: REF, wrapper: REACT_API.forwardRef, type },
  };
}
