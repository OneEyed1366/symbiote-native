// The members of a React class, and what each one is in the function that takes its place
import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  ClassMethod,
  ClassProperty,
  Expression,
  Node,
  Statement,
  TSPropertySignature,
  TSType,
} from '@babel/types';
import { babelTypes as t, someNode } from '../source-graph.ts';
import { shorthandProperty } from './codegen.ts';
import { refuse } from './ledger.ts';
import {
  DISPLAY_NAME,
  REACT_API,
  REACT_MODULE,
  isFunctionValue,
  thisMemberName,
} from './react-shapes.ts';
import type { IReactApi } from './react-shapes.ts';
import { effectOn } from './vue-sfc/render-checks.ts';

export const DEFAULT_PROPS = 'defaultProps';
export const RENDER = 'render';
const CREATE_REF = 'createRef';
const ELEMENT_REF = 'ElementRef';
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

export function lifecycleOf(declaration: ClassDeclaration) {
  const names = declaration.body.body
    .map(memberName)
    .filter(name => NO_TWIN.has(name));
  // `createRef` has no runtime in a kept class either
  const hasRef = someNode(declaration, each =>
    t.isIdentifier(each, { name: CREATE_REF }),
  );
  return {
    told: names.filter(name => TOLD.has(name)),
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

// What a constructor does besides `super` and `.bind(this)` runs once, its `props` read as
// `this.props`. One that touches `this` otherwise is no such code, so null
function onceStatements(member: NodePath<ClassMethod>): Statement[] | null {
  const { body, params } = member.node;
  const own = body.body.filter(statement => {
    if (!t.isExpressionStatement(statement)) return true;
    const { expression } = statement;
    if (t.isCallExpression(expression)) return !t.isSuper(expression.callee);
    if (
      !t.isAssignmentExpression(expression) ||
      !t.isCallExpression(expression.right)
    )
      return true;
    const { callee } = expression.right;
    return (
      !t.isMemberExpression(callee) ||
      !t.isIdentifier(callee.property, { name: 'bind' })
    );
  });
  const isBound = own.some(statement =>
    someNode(
      statement,
      each => t.isThisExpression(each) || t.isReturnStatement(each),
    ),
  );
  if (isBound) return null;
  const [param] = params;
  const binding = t.isIdentifier(param)
    ? member.scope.getBinding(param.name)
    : undefined;
  for (const reference of binding?.referencePaths ?? []) {
    reference.replaceWith(
      t.memberExpression(t.thisExpression(), t.identifier('props')),
    );
  }
  return own;
}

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

// Takes `render`, `static defaultProps` and the constructor; the rest must be declarable
export function readClass(
  declaration: NodePath<ClassDeclaration>,
): IClassParts {
  let render: NodePath<ClassMethod> | null = null;
  let declared: Expression | null = t.objectExpression([]);
  let onMount: Statement[] = [];
  const others: Node[] = [];
  for (const member of declaration.get('body').get('body')) {
    const { node } = member;
    const isConstructor =
      member.isClassMethod() && member.node.kind === CONSTRUCTOR;
    const once = isConstructor ? onceStatements(member) : null;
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
    } else if (!isStaticField(node, DISPLAY_NAME)) others.push(node);
  }
  // An own method or field React does not call is what the lowered function can declare
  const members = others.map(node => {
    const name = memberName(node);
    const isOwn =
      t.isClassProperty(node) || t.isClassMethod(node, { kind: 'method' });
    return isOwn && !node.static && !NO_TWIN.has(name)
      ? { name, node }
      : refuse(`class component member ${name} has no rule`);
  });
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

const isCalled = ({ node }: IMember): boolean =>
  t.isClassMethod(node) || isFunctionValue(node.value);

// What `this.x` reads: a method and a `createRef` box by name, any other field through `current`
function readOf(member: IMember): Expression {
  const value = t.isClassProperty(member.node) ? member.node.value : null;
  const callee = t.isCallExpression(value) ? value.callee : null;
  const factory = t.isMemberExpression(callee) ? callee.property : callee;
  const isNamed =
    isCalled(member) || t.isIdentifier(factory, { name: CREATE_REF });
  const name = t.identifier(member.local);
  return isNamed ? name : t.memberExpression(name, t.identifier(CURRENT));
}

// A `createRef()` box typed `ElementRef<X>` is annotated with the type of what it holds
function heldElement(written: TSType | null): TSType | null {
  const name = t.isTSTypeReference(written) ? written.typeName : null;
  const bare = t.isTSQualifiedName(name) ? name.right : name;
  return t.isIdentifier(bare, { name: ELEMENT_REF }) ? written : null;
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

// Для `ElementRef<any>` берём только вызовы без аргументов, результат которых класс игнорирует
function typeDelegatedRefs(
  declaration: NodePath<ClassDeclaration>,
  members: ReadonlyMap<string, IMember>,
): void {
  const handles = new Map<string, Set<string>>();
  declaration.traverse({
    OptionalCallExpression({ node, parent }) {
      if (!t.isExpressionStatement(parent) || node.arguments.length !== 0)
        return;
      const { callee } = node;
      if (
        !t.isOptionalMemberExpression(callee) ||
        callee.computed ||
        !t.isIdentifier(callee.property)
      )
        return;
      const box = callee.object;
      if (
        !t.isMemberExpression(box, { computed: false }) ||
        !t.isIdentifier(box.property, { name: CURRENT })
      )
        return;
      const field = thisMemberName(box.object);
      if (!field) return;
      const methods = handles.get(field) ?? new Set<string>();
      methods.add(callee.property.name);
      handles.set(field, methods);
    },
  });
  for (const member of members.values()) {
    const methods = handles.get(member.name);
    if (!methods || !t.isClassProperty(member.node)) continue;
    const annotation = member.node.typeAnnotation;
    if (!t.isTSTypeAnnotation(annotation)) continue;
    const type = heldElement(annotation.typeAnnotation);
    if (
      !t.isTSTypeReference(type) ||
      !t.isTSAnyKeyword(type.typeParameters?.params[0])
    )
      continue;
    const signatures = Array.from(methods, name =>
      t.tsMethodSignature(
        t.identifier(name),
        null,
        [],
        t.tsTypeAnnotation(t.tsVoidKeyword()),
      ),
    );
    const value = member.node.value;
    if (t.isCallExpression(value) && !value.typeParameters)
      value.typeParameters = t.tsTypeParameterInstantiation([
        t.tsTypeLiteral(signatures),
      ]);
  }
}

// Rewrites each `this.member`, then lists fields, methods and the handle of the public ones
export function lowerMembers(
  declaration: NodePath<ClassDeclaration>,
  parts: IClassParts,
  react: Map<string, string>,
): ILowered {
  const members = nameMembers(declaration, parts.members);
  typeDelegatedRefs(declaration, members);
  declaration.traverse({
    MemberExpression(path) {
      const name = thisMemberName(path.node);
      const member = name && members.get(name);
      if (member) path.replaceWith(readOf(member));
    },
  });
  const all = [...members.values()];
  const methods = all.filter(isCalled);
  const ordered = [...all.filter(member => !isCalled(member)), ...methods];
  const handed = methods.filter(isPublic).map(({ name, local }) => {
    const entry = shorthandProperty(name);
    if (local !== name)
      Object.assign(entry, { shorthand: false, value: t.identifier(local) });
    return entry;
  });
  const hasField = ordered.some(member => !isCalled(member));
  const apis: IReactApi[] = hasField ? [REACT_API.useRef] : [];
  if (handed.length > 0)
    apis.push(REACT_API.useImperativeHandle, REACT_API.forwardRef);
  if (parts.onMount.length > 0) apis.push(REACT_API.useEffect);
  importReact(declaration, react, apis);
  // In the render, where the walk that names the props still reaches it
  const drawn = parts.render.node.body;
  drawn.body.unshift(...parts.onMount.map(each => effectOn(each, [], react)));
  const statements = ordered.map(declarationOf);
  if (handed.length === 0) return { statements, ref: null };
  const type = exportHandleType(declaration, methods.filter(isPublic));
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
