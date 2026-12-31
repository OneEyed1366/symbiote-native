import type {
  ClassDeclaration,
  Node,
  Program,
  TSType,
  TSTypeAnnotation,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t, traverse } from '../source-graph.ts';

type IFnLike = Extract<
  Node,
  {
    type:
      | 'ClassMethod'
      | 'FunctionDeclaration'
      | 'FunctionExpression'
      | 'ArrowFunctionExpression'
      | 'TSDeclareMethod';
  }
>;
type IComponentTypeName = 'ComponentType' | 'FC' | 'FunctionComponent' | 'VFC';
const COMPONENT_TYPE_NAMES: readonly IComponentTypeName[] = [
  'ComponentType',
  'FC',
  'FunctionComponent',
  'VFC',
];

function unwrapParamNode(node: Node): Node {
  let current = node;
  while (true) {
    if (t.isAssignmentPattern(current)) {
      current = current.left;
      continue;
    }
    if (t.isRestElement(current)) {
      current = current.argument;
      continue;
    }
    return current;
  }
}

function applyParamType(target: Node, annotation: TSTypeAnnotation): void {
  const plain = unwrapParamNode(target);
  switch (plain.type) {
    case 'Identifier':
    case 'ObjectPattern':
    case 'ArrayPattern':
      plain.typeAnnotation = t.cloneNode(annotation, true);
  }
}

function copyParamTypes(
  target: readonly Node[],
  source: readonly Node[],
): TSType[] {
  const collected: TSType[] = [];
  target.forEach((param, index) => {
    const from = source[index];
    const fromNode = from ? unwrapParamNode(from) : null;
    let annotation: TSTypeAnnotation | null = null;
    if (
      fromNode &&
      (t.isIdentifier(fromNode) ||
        t.isObjectPattern(fromNode) ||
        t.isArrayPattern(fromNode))
    ) {
      const candidate = fromNode.typeAnnotation;
      if (candidate && t.isTSTypeAnnotation(candidate)) annotation = candidate;
    }
    if (annotation === null) return;
    applyParamType(param, annotation);
    collected.push(annotation.typeAnnotation);
    if (t.isIdentifier(fromNode) && fromNode.optional) {
      const plain = unwrapParamNode(param);
      if (t.isIdentifier(plain)) plain.optional = true;
    }
  });
  return collected;
}

export function varTypeAnnotationOf(node: Node | undefined): TSType | null {
  if (!t.isVariableDeclarator(node) || !t.isIdentifier(node.id)) return null;
  const ann = node.id.typeAnnotation;
  return ann && t.isTSTypeAnnotation(ann) ? ann.typeAnnotation : null;
}

function componentPropsType(node: Node | undefined): TSType | null {
  const type = varTypeAnnotationOf(node);
  if (!t.isTSTypeReference(type)) return null;
  const { typeName } = type;
  let name: string | null = null;
  if (t.isIdentifier(typeName)) name = typeName.name;
  else if (t.isTSQualifiedName(typeName)) name = typeName.right.name;
  if (name === null) return null;
  const isKnown = COMPONENT_TYPE_NAMES.some(item => item === name);
  if (!isKnown || !type.typeParameters) return null;
  const first = type.typeParameters.params[0];
  return first ?? null;
}

function memberKeyOf(member: Node): string | null {
  switch (member.type) {
    case 'ClassMethod':
    case 'ClassProperty':
    case 'TSDeclareMethod':
      switch (member.key.type) {
        case 'Identifier':
          return member.key.name;
        case 'StringLiteral':
          return member.key.value;
      }
  }
  return null;
}

function isFnLike(node: Node | undefined): node is IFnLike {
  switch (node?.type) {
    case 'ClassMethod':
    case 'TSDeclareMethod':
    case 'FunctionDeclaration':
    case 'FunctionExpression':
    case 'ArrowFunctionExpression':
      return true;
    default:
      return false;
  }
}

function mergeMethod(target: Node, source: Node): TSType[] {
  if (!isFnLike(target) || !isFnLike(source)) return [];
  const types = copyParamTypes(target.params, source.params);
  const ann = source.returnType;
  if (ann && t.isTSTypeAnnotation(ann)) {
    target.returnType = t.cloneNode(ann, true);
    types.push(ann.typeAnnotation);
  }
  return types;
}

function mergeProperty(target: Node, source: Node): TSType[] {
  if (!t.isClassProperty(target) || !t.isClassProperty(source)) return [];
  if (t.isIdentifier(target.key, { name: 'state' })) {
    target.typeAnnotation = t.tsTypeAnnotation(t.tsAnyKeyword());
    return [];
  }
  if (t.isIdentifier(target.key, { name: 'defaultProps' })) {
    target.typeAnnotation = null;
    return [];
  }
  if (t.isNullLiteral(target.value)) {
    target.typeAnnotation = t.tsTypeAnnotation(t.tsAnyKeyword());
    return [];
  }
  const ann = source.typeAnnotation;
  if (!ann || !t.isTSTypeAnnotation(ann)) return [];
  target.typeAnnotation = t.cloneNode(ann, true);
  const types = [ann.typeAnnotation];
  const fnType = ann.typeAnnotation;
  const value = target.value;
  if (
    t.isTSFunctionType(fnType) &&
    t.isArrowFunctionExpression(value) &&
    fnType.typeAnnotation
  ) {
    const ret = fnType.typeAnnotation;
    if (t.isTSTypeAnnotation(ret)) {
      types.push(...copyParamTypes(value.params, fnType.parameters));
      value.returnType = t.cloneNode(ret, true);
      types.push(ret.typeAnnotation);
    }
  }
  return types;
}

export function mergeClassTypes(
  target: ClassDeclaration,
  source: ClassDeclaration,
): TSType[] {
  const types: TSType[] = [];
  const superParams = source.superTypeParameters;
  if (superParams && t.isTSTypeParameterInstantiation(superParams)) {
    target.superTypeParameters = t.cloneNode(superParams, true);
    types.push(...superParams.params);
  }
  const sourceMembers = new Map<string, Node>();
  for (const member of source.body.body) {
    const key = memberKeyOf(member);
    if (key !== null) sourceMembers.set(key, member);
  }
  for (const member of target.body.body) {
    const key = memberKeyOf(member);
    const other = key === null ? undefined : sourceMembers.get(key);
    if (!other) continue;
    types.push(...mergeMethod(member, other), ...mergeProperty(member, other));
  }
  return types;
}

function typeVarAny(declarator: VariableDeclarator, allowBare = false): void {
  if (!t.isIdentifier(declarator.id) || declarator.id.typeAnnotation) return;
  if (declarator.init === null) {
    if (allowBare)
      declarator.id.typeAnnotation = t.tsTypeAnnotation(t.tsAnyKeyword());
    return;
  }
  const init = declarator.init;
  const loose =
    t.isNullLiteral(init) ||
    (t.isArrayExpression(init) && init.elements.length === 0);
  if (!loose) return;
  declarator.id.typeAnnotation = t.tsTypeAnnotation(t.tsAnyKeyword());
}

export function typeUntypedLocals(program: Program): void {
  traverse(t.file(program), {
    VariableDeclarator(path) {
      const decl = path.parentPath;
      const stmt = decl?.isVariableDeclaration() ? decl.parentPath : undefined;
      const isLoopLeft = Boolean(
        stmt?.isForInStatement() || stmt?.isForOfStatement(),
      );
      if (!isLoopLeft) typeVarAny(path.node, true);
    },
    Function(path) {
      for (const param of path.node.params) {
        const target = t.isAssignmentPattern(param) ? param.left : param;
        if (!t.isIdentifier(target)) continue;
        if (target.name === 'this' || target.typeAnnotation) continue;
        target.typeAnnotation = t.tsTypeAnnotation(t.tsAnyKeyword());
      }
    },
    ClassProperty({ node }) {
      if (node.typeAnnotation || !t.isNullLiteral(node.value)) return;
      node.typeAnnotation = t.tsTypeAnnotation(t.tsAnyKeyword());
    },
  });
}

const USE_REF = 'useRef';

function typeEmptyRef(node: Node): void {
  if (
    !t.isCallExpression(node) ||
    !t.isIdentifier(node.callee, { name: USE_REF })
  )
    return;
  if (node.typeParameters || node.arguments.length !== 1) return;
  const [arg] = node.arguments;
  if (t.isObjectExpression(arg) && arg.properties.length === 0) {
    node.typeParameters = t.tsTypeParameterInstantiation([t.tsAnyKeyword()]);
  }
}

// Root `.d.ts` fallback only touches loose module bindings, never hook or helper params
export function typeModuleLooseBindings(program: Program): void {
  for (const statement of program.body) {
    const inner = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    if (!t.isVariableDeclaration(inner)) continue;
    for (const decl of inner.declarations) typeVarAny(decl, true);
  }
  t.traverseFast(program, typeEmptyRef);
}

export function mergeFnTypes(fn: IFnLike, from: Node | undefined): TSType[] {
  if (!from) return [];
  if (isFnLike(from)) return mergeMethod(fn, from);
  const tsFnType = varTypeAnnotationOf(from);
  const tsFn = tsFnType && t.isTSFunctionType(tsFnType) ? tsFnType : null;
  if (tsFn !== null && tsFn.typeAnnotation) {
    const ret = tsFn.typeAnnotation;
    if (!t.isTSTypeAnnotation(ret)) return [];
    const types = copyParamTypes(fn.params, tsFn.parameters);
    fn.returnType = t.cloneNode(ret, true);
    types.push(ret.typeAnnotation);
    return types;
  }
  const propsType = componentPropsType(from);
  if (propsType === null || fn.params.length === 0) return [];
  applyParamType(fn.params[0], t.tsTypeAnnotation(propsType));
  return [propsType];
}
