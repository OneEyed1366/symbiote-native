import type { NodePath } from '@babel/traverse';
import type { Function as IFunction, TSType } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

// The reads `props.a` by name: a write, or `props[key]`, is not one
export function readsOf(references: NodePath[]): Map<string, NodePath[]> {
  const reads = new Map<string, NodePath[]>();
  for (const reference of references) {
    const member = reference.parentPath;
    if (!member?.isMemberExpression() && !member?.isOptionalMemberExpression())
      continue;
    const { object, property, computed } = member.node;
    if (object !== reference.node || computed || !t.isIdentifier(property))
      continue;
    const target = member.parentPath.node;
    if (t.isAssignmentExpression(target) && target.left === member.node)
      continue;
    reads.set(property.name, [...(reads.get(property.name) ?? []), reference]);
  }
  return reads;
}

// The names the element writes on either side of the spread
export function writtenAround(spread: NodePath): {
  before: string[];
  after: string[];
} {
  const attribute = spread.parentPath;
  const element = attribute?.parentPath?.node;
  if (!attribute?.isJSXSpreadAttribute() || !t.isJSXOpeningElement(element))
    return { before: [], after: [] };
  const at = element.attributes.indexOf(attribute.node);
  const names = element.attributes.map(each =>
    t.isJSXAttribute(each) && t.isJSXIdentifier(each.name)
      ? each.name.name
      : '',
  );
  return { before: names.slice(0, at), after: names.slice(at + 1) };
}

export function projectRestQueries(
  fn: NodePath<IFunction>,
  rest: string,
  type: TSType,
  reads?: ReadonlyMap<string, NodePath[]>,
) {
  const binding = fn.scope.getBinding(rest);
  if (!binding?.constant) return;
  fn.traverse({
    TSTypeQuery(path) {
      const { exprName } = path.node;
      if (
        !t.isTSQualifiedName(exprName) ||
        !t.isIdentifier(exprName.left, { name: rest })
      )
        return;
      if (
        path.scope.getBinding(rest) !== binding ||
        reads?.has(exprName.right.name) === false
      )
        return;
      const key = t.tsLiteralType(t.stringLiteral(exprName.right.name));
      path.replaceWith(t.tsIndexedAccessType(t.cloneNode(type), key));
    },
  });
}
