import type { Binding, NodePath } from '@babel/traverse';
import type { MemberExpression, Node, VariableDeclarator } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';
import { isAnyAnnotation } from './flow-local-inference.ts';

type IElementKeyword = 'string' | 'number' | 'boolean';
type IEvidence = IElementKeyword | 'any' | 'empty-array' | 'unknown' | null;

const ELEMENT_KEYWORDS: Partial<Record<Node['type'], IElementKeyword>> = {
  StringTypeAnnotation: 'string',
  TSStringKeyword: 'string',
  NumberTypeAnnotation: 'number',
  TSNumberKeyword: 'number',
  BooleanTypeAnnotation: 'boolean',
  TSBooleanKeyword: 'boolean',
};

const KEYWORD_BUILDERS = {
  string: t.tsStringKeyword,
  number: t.tsNumberKeyword,
  boolean: t.tsBooleanKeyword,
} as const;

function genericArrayParam(inner: Node): Node | null {
  if (
    t.isGenericTypeAnnotation(inner) &&
    t.isIdentifier(inner.id, { name: 'Array' })
  ) {
    return inner.typeParameters?.params.length === 1
      ? (inner.typeParameters.params[0] ?? null)
      : null;
  }
  if (
    t.isTSTypeReference(inner) &&
    t.isIdentifier(inner.typeName, { name: 'Array' })
  ) {
    return inner.typeParameters?.params.length === 1
      ? (inner.typeParameters.params[0] ?? null)
      : null;
  }
  return null;
}

function arrayElementKeyword(
  node: Node | null | undefined,
): IElementKeyword | null {
  const inner =
    t.isTypeAnnotation(node) || t.isTSTypeAnnotation(node)
      ? node.typeAnnotation
      : (node ?? null);
  if (!inner) return null;
  if (t.isArrayTypeAnnotation(inner) || t.isTSArrayType(inner)) {
    return ELEMENT_KEYWORDS[inner.elementType.type] ?? null;
  }
  const param = genericArrayParam(inner);
  return param ? (ELEMENT_KEYWORDS[param.type] ?? null) : null;
}

function valueEvidence(member: NodePath<MemberExpression>): IEvidence {
  const parent = member.parentPath;
  if (
    parent.isAssignmentExpression({ operator: '=' }) &&
    parent.node.left === member.node
  ) {
    const right = parent.node.right;
    if (t.isArrayExpression(right) && right.elements.length === 0)
      return 'empty-array';
    if (!t.isIdentifier(right)) return 'unknown';
    const annotation = member.scope.getBinding(right.name)?.identifier
      .typeAnnotation;
    if (isAnyAnnotation(annotation)) return 'any';
    return arrayElementKeyword(annotation) ?? 'unknown';
  }
  if (parent.isReturnStatement() && parent.node.argument === member.node) {
    return arrayElementKeyword(member.getFunctionParent()?.node.returnType);
  }
  return null;
}

function inferElementKeyword(binding: Binding): IElementKeyword | null {
  let inferred: IElementKeyword | null = null;
  for (const ref of binding.referencePaths) {
    const member = ref.parentPath;
    if (
      !member?.isMemberExpression() ||
      member.node.object !== ref.node ||
      !member.node.computed
    ) {
      return null;
    }
    const evidence = valueEvidence(member);
    if (evidence === 'unknown') return null;
    if (evidence === null || evidence === 'any' || evidence === 'empty-array')
      continue;
    if (inferred !== null && inferred !== evidence) return null;
    inferred = evidence;
  }
  return inferred;
}

// Infers `Record<string, T[]>` for a module-level empty object map when all typed array uses agree
export function typeFlowDictionary(path: NodePath<VariableDeclarator>): void {
  if (!path.scope.path.isProgram() || path.scope.getBinding('Record')) return;
  const { id, init } = path.node;
  if (!t.isIdentifier(id) || id.typeAnnotation) return;
  if (!t.isObjectExpression(init) || init.properties.length > 0) return;
  const binding = path.scope.getBinding(id.name);
  if (!binding?.constant || binding.referencePaths.length === 0) return;
  const element = inferElementKeyword(binding);
  if (!element) return;
  const recordType = t.tsTypeReference(
    t.identifier('Record'),
    t.tsTypeParameterInstantiation([
      t.tsStringKeyword(),
      t.tsArrayType(KEYWORD_BUILDERS[element]()),
    ]),
  );
  id.typeAnnotation = t.tsTypeAnnotation(recordType);
}
