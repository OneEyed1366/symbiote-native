import type { NodePath, Scope } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  Expression,
  FunctionExpression,
  Identifier,
  MemberExpression,
  TSPropertySignature,
  TSType,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';

type IPropInfo = {
  assigned: Array<{ rhs: Expression; scope: Scope }>;
  called: boolean;
};

export function restFunctionType(param: TSType, returns: TSType): TSType {
  const rest = t.restElement(t.identifier('args'));
  rest.typeAnnotation = t.tsTypeAnnotation(t.tsArrayType(param));
  return t.tsFunctionType(null, [rest], t.tsTypeAnnotation(returns));
}

const unknownCallbackType = (): TSType =>
  restFunctionType(t.tsUnknownKeyword(), t.tsUnknownKeyword());

function typedFunctionParams(fn: ArrowFunctionExpression | FunctionExpression) {
  const params = fn.params.flatMap(param =>
    t.isIdentifier(param) && t.isTSTypeAnnotation(param.typeAnnotation)
      ? [t.cloneNode(param, true)]
      : [],
  );
  return params.length === fn.params.length ? params : null;
}

function promiseUnknownType(): TSType {
  return t.tsTypeReference(
    t.identifier('Promise'),
    t.tsTypeParameterInstantiation([t.tsUnknownKeyword()]),
  );
}

function functionExpandoType(
  fn: ArrowFunctionExpression | FunctionExpression,
  called: boolean,
): TSType | null {
  const params = typedFunctionParams(fn);
  if (params && t.isTSTypeAnnotation(fn.returnType)) {
    return t.tsFunctionType(null, params, t.cloneNode(fn.returnType, true));
  }
  const [only] = fn.params;
  if (fn.params.length === 1 && t.isIdentifier(only) && !only.typeAnnotation) {
    const arg = t.identifier(only.name);
    arg.typeAnnotation = t.tsTypeAnnotation(unknownCallbackType());
    return t.tsFunctionType(
      null,
      [arg],
      t.tsTypeAnnotation(promiseUnknownType()),
    );
  }
  return called ? unknownCallbackType() : null;
}

function identifierAnnotationType(
  rhs: Expression,
  scope: Scope,
): TSType | null {
  if (!t.isIdentifier(rhs)) return null;
  const annotation = scope.getBinding(rhs.name)?.identifier.typeAnnotation;
  if (!t.isTSTypeAnnotation(annotation)) return null;
  return t.isTSAnyKeyword(annotation.typeAnnotation)
    ? null
    : t.cloneNode(annotation.typeAnnotation, true);
}

function returnedFunctionType(rhs: Expression, scope: Scope): TSType | null {
  if (!t.isCallExpression(rhs) || !t.isIdentifier(rhs.callee)) return null;
  const fnPath = scope.getBinding(rhs.callee.name)?.path;
  if (!fnPath?.isFunctionDeclaration()) return null;
  const statements = fnPath.node.body.body;
  const last = statements.at(-1);
  if (!t.isReturnStatement(last)) return null;
  const arg = last.argument;
  if (!t.isArrowFunctionExpression(arg) && !t.isFunctionExpression(arg))
    return null;
  const params = typedFunctionParams(arg);
  if (!params || params.length === 0) return null;
  return t.tsFunctionType(
    null,
    params,
    t.tsTypeAnnotation(promiseUnknownType()),
  );
}

function singleAssignmentType(
  rhs: Expression,
  scope: Scope,
  called: boolean,
): TSType | null {
  if (t.isArrowFunctionExpression(rhs) || t.isFunctionExpression(rhs)) {
    return functionExpandoType(rhs, called);
  }
  if (t.isIdentifier(rhs)) {
    return (
      identifierAnnotationType(rhs, scope) ??
      (called ? unknownCallbackType() : t.tsTypeQuery(t.identifier(rhs.name)))
    );
  }
  return (
    returnedFunctionType(rhs, scope) ??
    (t.isCallExpression(rhs) || called ? unknownCallbackType() : null)
  );
}

const NATIVE_PROMISE_METHODS: ReadonlySet<string> = new Set([
  'then',
  'catch',
  'finally',
] as const satisfies readonly (keyof Promise<unknown>)[]);

function expandoTypeOf(info: IPropInfo): TSType | null {
  if (info.assigned.length === 0) return null;
  if (info.assigned.length === 1) {
    const [entry] = info.assigned;
    return entry
      ? singleAssignmentType(entry.rhs, entry.scope, info.called)
      : null;
  }
  for (const entry of info.assigned) {
    const annotated = identifierAnnotationType(entry.rhs, entry.scope);
    if (annotated) return annotated;
  }
  return info.called ? unknownCallbackType() : null;
}

type IClosedKeys = {
  param: Identifier;
  keys: string[];
};

// Kept apart so closed-key lookup stays readable under the branch limit
function localFunctionOf(fnPath: NodePath | null | undefined) {
  if (!fnPath?.isFunctionDeclaration() || !fnPath.node.id) return null;
  const parent = fnPath.parentPath;
  if (
    parent?.isExportNamedDeclaration() ||
    parent?.isExportDefaultDeclaration()
  )
    return null;
  return {
    name: fnPath.node.id.name,
    params: fnPath.node.params,
    scope: fnPath.scope.parent,
  };
}

function closedKeySource(member: NodePath<MemberExpression>) {
  const key = member.node.property;
  if (!t.isIdentifier(key)) return null;
  const keyBinding = member.scope.getBinding(key.name);
  if (!keyBinding?.constant || keyBinding.identifier.typeAnnotation)
    return null;
  const fn = localFunctionOf(keyBinding.path.parentPath);
  if (!fn) return null;
  const paramNode = keyBinding.path.node;
  const paramIndex = t.isIdentifier(paramNode)
    ? fn.params.indexOf(paramNode)
    : -1;
  const fnBinding = fn.scope?.getBinding(fn.name);
  if (paramIndex < 0 || !fnBinding?.constant) return null;
  return {
    param: keyBinding.identifier,
    paramIndex,
    references: fnBinding.referencePaths,
  };
}

function closedLiteralKeys(
  member: NodePath<MemberExpression>,
): IClosedKeys | null {
  const source = closedKeySource(member);
  if (!source) return null;
  const keys = new Set<string>();
  for (const callRef of source.references) {
    const call = callRef.parentPath;
    if (!call?.isCallExpression() || call.node.callee !== callRef.node)
      return null;
    const arg = call.node.arguments[source.paramIndex];
    if (!t.isStringLiteral(arg) || NATIVE_PROMISE_METHODS.has(arg.value))
      return null;
    keys.add(arg.value);
  }
  return keys.size > 0 ? { param: source.param, keys: [...keys] } : null;
}

function addPropInfo(props: Map<string, IPropInfo>, name: string): IPropInfo {
  const existing = props.get(name);
  if (existing) return existing;
  const created: IPropInfo = { assigned: [], called: false };
  props.set(name, created);
  return created;
}

function recordComputedWrite(
  member: NodePath<MemberExpression>,
  props: Map<string, IPropInfo>,
  closedParams: IClosedKeys[],
): void {
  const parent = member.parentPath;
  if (
    !parent.isAssignmentExpression({ operator: '=' }) ||
    parent.node.left !== member.node
  )
    return;
  const closed = closedLiteralKeys(member);
  if (!closed) return;
  closedParams.push(closed);
  for (const name of closed.keys) {
    addPropInfo(props, name).assigned.push({
      rhs: parent.node.right,
      scope: parent.scope,
    });
  }
}

function collectPromiseProps(references: NodePath[]): {
  props: Map<string, IPropInfo>;
  closedParams: IClosedKeys[];
} {
  const props = new Map<string, IPropInfo>();
  const closedParams: IClosedKeys[] = [];
  for (const ref of references) {
    const member = ref.parentPath;
    if (!member?.isMemberExpression() || member.node.object !== ref.node)
      continue;
    if (member.node.computed) {
      recordComputedWrite(member, props, closedParams);
      continue;
    }
    if (!t.isIdentifier(member.node.property)) continue;
    const name = member.node.property.name;
    if (NATIVE_PROMISE_METHODS.has(name)) continue;
    const info = addPropInfo(props, name);
    const parent = member.parentPath;
    if (
      parent.isAssignmentExpression({ operator: '=' }) &&
      parent.node.left === member.node
    ) {
      info.assigned.push({ rhs: parent.node.right, scope: parent.scope });
    } else if (
      parent.isCallExpression() &&
      parent.node.callee === member.node
    ) {
      info.called = true;
    }
  }
  return { props, closedParams };
}

// Kept apart so `typePromiseExpando` stays under the branch limit
function annotateClosedParams(closedParams: IClosedKeys[]): void {
  for (const closed of closedParams) {
    const literals = closed.keys.map(key =>
      t.tsLiteralType(t.stringLiteral(key)),
    );
    const [only] = literals;
    const keyType =
      literals.length === 1 && only ? only : t.tsUnionType(literals);
    closed.param.typeAnnotation = t.tsTypeAnnotation(keyType);
  }
}

function buildExpandoMembers(
  props: Map<string, IPropInfo>,
): TSPropertySignature[] {
  const members: TSPropertySignature[] = [];
  for (const [name, info] of props) {
    const type = expandoTypeOf(info);
    if (!type) continue;
    const signature = t.tsPropertySignature(
      t.identifier(name),
      t.tsTypeAnnotation(type),
    );
    signature.optional = true;
    members.push(signature);
  }
  return members;
}

// Types properties assigned to a Flow `new Promise(...)`, keeping native methods and generics
export function typePromiseExpando(path: NodePath<VariableDeclarator>): void {
  const { id, init } = path.node;
  if (!t.isIdentifier(id) || id.typeAnnotation) return;
  if (
    !t.isNewExpression(init) ||
    !t.isIdentifier(init.callee, { name: 'Promise' })
  )
    return;
  if (path.scope.getBinding('Promise')) return;
  const binding = path.scope.getBinding(id.name);
  if (!binding?.constant || binding.referencePaths.length === 0) return;
  const { props, closedParams } = collectPromiseProps(binding.referencePaths);
  const members = buildExpandoMembers(props);
  if (members.length === 0) return;
  annotateClosedParams(closedParams);
  const typeArgs =
    t.isTSTypeParameterInstantiation(init.typeParameters) &&
    init.typeParameters.params.length > 0
      ? t.cloneNode(init.typeParameters, true)
      : t.tsTypeParameterInstantiation([t.tsUnknownKeyword()]);
  const base = t.tsTypeReference(t.identifier('Promise'), typeArgs);
  id.typeAnnotation = t.tsTypeAnnotation(
    t.tsIntersectionType([base, t.tsTypeLiteral(members)]),
  );
}
