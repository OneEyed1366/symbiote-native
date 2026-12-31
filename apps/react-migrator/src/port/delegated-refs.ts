import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  ClassMethod,
  ClassProperty,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { thisMemberName } from './react-shapes.ts';

export function heldElement(written: TSType | null): TSType | null {
  const name = t.isTSTypeReference(written) ? written.typeName : null;
  const bare = t.isTSQualifiedName(name) ? name.right : name;
  return t.isIdentifier(bare, { name: 'ElementRef' }) ? written : null;
}

// Для `ElementRef<any>` берём только вызовы без аргументов, результат которых класс игнорирует
function delegatedMethods(declaration: NodePath<ClassDeclaration>) {
  const handles = new Map<string, Set<string>>();
  declaration.traverse({
    OptionalMemberExpression({ node, parentPath }) {
      if (
        !parentPath.isOptionalCallExpression() ||
        parentPath.node.arguments.length
      )
        return;
      if (!parentPath.parentPath.isExpressionStatement()) return;
      const { object, property, computed } = node;
      if (computed || !t.isIdentifier(property)) return;
      if (!t.isMemberExpression(object) || object.computed) return;
      if (!t.isIdentifier(object.property, { name: 'current' })) return;
      const field = thisMemberName(object.object);
      if (!field) return;
      const methods = handles.get(field) ?? new Set<string>();
      methods.add(property.name);
      handles.set(field, methods);
    },
  });
  return handles;
}

export function typeDelegatedRefs(
  declaration: NodePath<ClassDeclaration>,
  members: ReadonlyMap<string, { node: ClassMethod | ClassProperty }>,
): void {
  for (const [field, methods] of delegatedMethods(declaration)) {
    const node = members.get(field)?.node;
    if (!t.isClassProperty(node)) continue;
    const { typeAnnotation, value: call } = node;
    if (!t.isCallExpression(call) || call.typeParameters) continue;
    if (!t.isTSTypeAnnotation(typeAnnotation)) continue;
    const element = heldElement(typeAnnotation.typeAnnotation);
    if (!t.isTSTypeReference(element)) continue;
    if (!t.isTSAnyKeyword(element.typeParameters?.params[0])) continue;
    const signatures = Array.from(methods, name =>
      t.tsMethodSignature(
        t.identifier(name),
        null,
        [],
        t.tsTypeAnnotation(t.tsVoidKeyword()),
      ),
    );
    call.typeParameters = t.tsTypeParameterInstantiation([
      t.tsTypeLiteral(signatures),
    ]);
  }
}
