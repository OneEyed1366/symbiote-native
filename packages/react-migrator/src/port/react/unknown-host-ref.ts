import type { NodePath } from '@babel/traverse';
import type { JSXAttribute, JSXElement, TSType } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { importedType } from '../codegen.ts';
import { hostNodeType } from '../react-types.ts';

function hasUnknownRef(
  type: TSType,
  scope: NodePath['scope'],
  seen = new Set<string>(),
): boolean {
  if (t.isTSIntersectionType(type))
    return type.types.some(part => hasUnknownRef(part, scope, seen));
  if (t.isTSTypeReference(type) && t.isIdentifier(type.typeName)) {
    if (seen.has(type.typeName.name)) return false;
    seen.add(type.typeName.name);
    const binding = scope.getBinding(type.typeName.name);
    if (binding?.path.isTSTypeAliasDeclaration())
      return hasUnknownRef(
        binding.path.node.typeAnnotation,
        binding.scope,
        seen,
      );
    const program = scope.getProgramParent().path;
    if (!program.isProgram()) return false;
    for (const statement of program.node.body) {
      const declaration = t.isExportNamedDeclaration(statement)
        ? statement.declaration
        : statement;
      if (!t.isTSTypeAliasDeclaration(declaration)) continue;
      if (declaration.id.name !== type.typeName.name) continue;
      if (declaration.typeAnnotation === type) return false;
      return hasUnknownRef(declaration.typeAnnotation, scope, seen);
    }
    return false;
  }
  if (!t.isTSTypeLiteral(type)) return false;
  return type.members.some(member => {
    if (
      !t.isTSPropertySignature(member) ||
      !t.isIdentifier(member.key, { name: 'ref' })
    )
      return false;
    const ref = member.typeAnnotation?.typeAnnotation;
    if (!t.isTSTypeReference(ref)) return false;
    const name = ref.typeName;
    const isRef =
      t.isIdentifier(name, { name: 'Ref' }) ||
      (t.isTSQualifiedName(name) &&
        t.isIdentifier(name.right, { name: 'Ref' }));
    return isRef && t.isTSUnknownKeyword(ref.typeParameters?.params[0]);
  });
}

function narrowAttribute(
  attribute: JSXAttribute,
  path: NodePath<JSXElement>,
  adapter: string,
): void {
  if (!t.isJSXIdentifier(attribute.name, { name: 'ref' })) return;
  if (!t.isJSXExpressionContainer(attribute.value)) return;
  const expression = attribute.value.expression;
  if (!t.isMemberExpression(expression) || expression.computed) return;
  if (
    !t.isIdentifier(expression.object) ||
    !t.isIdentifier(expression.property, { name: 'ref' })
  )
    return;
  const binding = path.scope.getBinding(expression.object.name);
  if (!binding?.path.isIdentifier()) return;
  const annotation = binding.path.node.typeAnnotation;
  if (!t.isTSTypeAnnotation(annotation)) return;
  if (!hasUnknownRef(annotation.typeAnnotation, binding.scope)) return;
  const hostRef = importedType('react', 'Ref', hostNodeType(adapter));
  attribute.value.expression = t.tsAsExpression(
    expression,
    t.tsUnionType([hostRef, t.tsUndefinedKeyword()]),
  );
}

export function narrowUnknownHostRef(
  path: NodePath<JSXElement>,
  adapter: string,
): void {
  for (const attribute of path.node.openingElement.attributes) {
    if (t.isJSXAttribute(attribute)) narrowAttribute(attribute, path, adapter);
  }
}
