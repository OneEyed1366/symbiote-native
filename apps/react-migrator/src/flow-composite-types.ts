import type { Node, TSType, TSTypeElement } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';

export const asTs = (node: Node | null | undefined): TSType | null =>
  t.isTSType(node) ? node : null;

export function asTsList(nodes: readonly Node[]): TSType[] | null {
  const types = nodes.filter(each => t.isTSType(each));
  return types.length === nodes.length ? types : null;
}

// `{ ...A, b: T }` is `A & { b: T }`, and the `...` that leaves an object open has no spelling.
// The members are TypeScript's by now, the spreads still Flow's
export function objectType(node: Node): TSType | null {
  if (!t.isObjectTypeAnnotation(node)) return null;
  const written: Node[] = [
    ...node.properties,
    ...(node.indexers ?? []),
    ...(node.callProperties ?? []),
  ];
  written.sort((left, right) => (left.start ?? 0) - (right.start ?? 0));
  const spreads: TSType[] = [];
  const members: TSTypeElement[] = [];
  for (const each of written) {
    const spread = t.isObjectTypeSpreadProperty(each)
      ? asTs(each.argument)
      : null;
    if (spread === null && t.isTSTypeElement(each)) {
      members.push(each);
      continue;
    }
    if (spread === null) return null;
    spreads.push(spread);
  }
  const literal = t.tsTypeLiteral(members);
  return spreads.length === 0
    ? literal
    : t.tsIntersectionType([...spreads, literal]);
}

// Keep composite types apart so each case remains readable
export function listType(node: Node): TSType | null {
  switch (node.type) {
    case 'StringLiteralTypeAnnotation':
      return t.tsLiteralType(t.stringLiteral(node.value));
    case 'BooleanLiteralTypeAnnotation':
      return t.tsLiteralType(t.booleanLiteral(node.value));
    case 'NumberLiteralTypeAnnotation': {
      const magnitude = t.numericLiteral(Math.abs(node.value));
      return t.tsLiteralType(
        node.value < 0 ? t.unaryExpression('-', magnitude) : magnitude,
      );
    }
    case 'TupleTypeAnnotation':
    case 'UnionTypeAnnotation':
    case 'IntersectionTypeAnnotation': {
      const types = asTsList(node.types);
      if (types === null) return null;
      if (node.type === 'TupleTypeAnnotation') return t.tsTupleType(types);
      if (node.type === 'UnionTypeAnnotation') return t.tsUnionType(types);
      return t.tsIntersectionType(types);
    }
    default:
      return null;
  }
}
