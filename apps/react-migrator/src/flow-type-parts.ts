import type { Expression, Node, TSEntityName, TSType } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';
import { asTs, asTsList } from './flow-composite-types.ts';

export function entityName(node: Node): TSEntityName | null {
  return t.isIdentifier(node) || t.isTSQualifiedName(node) ? node : null;
}

const annotated = (node: Node | null | undefined): TSType | null =>
  t.isTSTypeAnnotation(node) ? node.typeAnnotation : null;

// `getEnforcing` throws for a missing module, so its result cannot be null
function castOf(expression: Expression, type: TSType): Node {
  const callee = t.isCallExpression(expression) ? expression.callee : null;
  const name = t.isMemberExpression(callee) ? callee.property : callee;
  if (!t.isIdentifier(name, { name: 'getEnforcing' }) || !t.isTSUnionType(type))
    return t.tsAsExpression(expression, type);
  const present = type.types.filter(
    each => !t.isTSNullKeyword(each) && !t.isTSUndefinedKeyword(each),
  );
  const [only] = present;
  return t.tsAsExpression(
    expression,
    present.length === 1 && only ? only : t.tsUnionType(present),
  );
}

function nullable(node: Node): TSType | null {
  if (!t.isNullableTypeAnnotation(node)) return null;
  const type = asTs(node.typeAnnotation);
  return (
    type && t.tsUnionType([type, t.tsNullKeyword(), t.tsUndefinedKeyword()])
  );
}

function indexed(objectNode: Node, indexNode: Node): TSType | null {
  const object = asTs(objectNode);
  const index = asTs(indexNode);
  return object && index && t.tsIndexedAccessType(object, index);
}

const WRAPPERS: Partial<Record<Node['type'], (node: Node) => TSType | null>> = {
  NullableTypeAnnotation: nullable,
  IndexedAccessType: node =>
    t.isIndexedAccessType(node)
      ? indexed(node.objectType, node.indexType)
      : null,
  OptionalIndexedAccessType: node =>
    t.isOptionalIndexedAccessType(node)
      ? indexed(node.objectType, node.indexType)
      : null,
  ArrayTypeAnnotation: node => {
    if (!t.isArrayTypeAnnotation(node)) return null;
    const element = asTs(node.elementType);
    return element && t.tsArrayType(element);
  },
  TypeofTypeAnnotation: node => {
    if (!t.isTypeofTypeAnnotation(node)) return null;
    const argument = asTs(node.argument);
    return t.isTSTypeReference(argument)
      ? t.tsTypeQuery(argument.typeName)
      : null;
  },
};

export function typeParts(node: Node): Node | null {
  switch (node.type) {
    case 'TypeAnnotation': {
      const type = asTs(node.typeAnnotation);
      return type && t.tsTypeAnnotation(type);
    }
    case 'TypeParameter':
      return t.tsTypeParameter(
        annotated(node.bound),
        asTs(node.default),
        node.name,
      );
    case 'TypeCastExpression': {
      const type = annotated(node.typeAnnotation);
      return type && castOf(node.expression, type);
    }
    case 'TypeParameterDeclaration': {
      const params = node.params.filter(each => t.isTSTypeParameter(each));
      return params.length === node.params.length
        ? t.tsTypeParameterDeclaration(params)
        : null;
    }
    case 'TypeParameterInstantiation': {
      const types = asTsList(node.params);
      return types && t.tsTypeParameterInstantiation(types);
    }
    case 'QualifiedTypeIdentifier': {
      const left = entityName(node.qualification);
      return left && t.tsQualifiedName(left, node.id);
    }
    default:
      return WRAPPERS[node.type]?.(node) ?? null;
  }
}
