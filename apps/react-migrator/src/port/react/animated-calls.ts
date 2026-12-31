import type { NodePath, Scope } from '@babel/traverse';
import type { Identifier, Program } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { isNativeImport } from '../native-value-imports.ts';
import { TYPE_ONLY } from '../react-shapes.ts';

const CREATE_ANIMATED_COMPONENT = 'createAnimatedComponent';
const ANIMATED_COMPONENT = 'AnimatedComponent';
const RN_MODULE = 'react-native';

function rnAnimatedValueLocal(program: NodePath<Program>): string | null {
  for (const statement of program.node.body) {
    if (
      !t.isImportDeclaration(statement) ||
      statement.source.value !== RN_MODULE ||
      statement.importKind === TYPE_ONLY
    )
      continue;
    for (const specifier of statement.specifiers) {
      if (
        t.isImportSpecifier(specifier) &&
        specifier.importKind !== TYPE_ONLY &&
        t.isIdentifier(specifier.imported, { name: 'Animated' })
      ) {
        return specifier.local.name;
      }
    }
  }
  return null;
}

function isRnAnimatedImport(scope: Scope, name: string): boolean {
  const binding = scope.getBinding(name);
  if (!binding?.path.isImportSpecifier()) return false;
  const decl = binding.path.parentPath?.node;
  if (!t.isImportDeclaration(decl) || decl.source.value !== RN_MODULE)
    return false;
  return t.isIdentifier(binding.path.node.imported, { name: 'Animated' });
}

// `Animated.AnimatedComponent<T>` refers to RN's namespace, which the adapter replaces
export function retypeAnimatedComponentTypes(program: NodePath<Program>): void {
  const valueLocal = rnAnimatedValueLocal(program);
  if (!valueLocal) return;
  program.traverse({
    TSTypeReference(path) {
      const { typeName, typeParameters } = path.node;
      if (
        !t.isTSQualifiedName(typeName) ||
        !t.isIdentifier(typeName.left) ||
        !t.isIdentifier(typeName.right, { name: ANIMATED_COMPONENT })
      )
        return;
      if (typeParameters?.params.length !== 1) return;
      if (!isRnAnimatedImport(path.scope, typeName.left.name)) return;
      const [target] = typeParameters.params;
      const componentProps = t.tsImportType(
        t.stringLiteral('react'),
        t.identifier('ComponentProps'),
        t.tsTypeParameterInstantiation([t.cloneNode(target, true)]),
      );
      const fnType = t.tsTypeQuery(
        t.tsQualifiedName(
          t.identifier(valueLocal),
          t.identifier(CREATE_ANIMATED_COMPONENT),
        ),
        t.tsTypeParameterInstantiation([componentProps]),
      );
      path.replaceWith(
        t.tsTypeReference(
          t.identifier('ReturnType'),
          t.tsTypeParameterInstantiation([fnType]),
        ),
      );
    },
  });
}

function assignedAnimatedValue(
  program: NodePath<Program>,
  owner: string,
  field: string,
): string | null {
  const assignments = program.node.body.flatMap(statement => {
    if (!t.isExpressionStatement(statement)) return [];
    const value = statement.expression;
    if (!t.isAssignmentExpression(value, { operator: '=' })) return [];
    if (!t.isMemberExpression(value.left, { computed: false })) return [];
    if (!t.isIdentifier(value.left.object, { name: owner })) return [];
    if (!t.isIdentifier(value.left.property, { name: field })) return [];
    return [value.right];
  });
  if (assignments.length !== 1 || !t.isIdentifier(assignments[0])) return null;
  const name = assignments[0].name;
  const binding = program.scope.getBinding(name);
  const init = binding?.path.isVariableDeclarator()
    ? binding.path.node.init
    : null;
  if (!binding?.constant || !t.isCallExpression(init)) return null;
  if (!t.isMemberExpression(init.callee, { computed: false })) return null;
  if (!t.isIdentifier(init.callee.object)) return null;
  if (
    !t.isIdentifier(init.callee.property, { name: CREATE_ANIMATED_COMPONENT })
  )
    return null;
  if (!isRnAnimatedImport(program.scope, init.callee.object.name)) return null;
  return t.isIdentifier(init.arguments[0], { name: owner }) ? name : null;
}
function animatedStaticOwner(
  field: NodePath<import('@babel/types').ClassProperty>,
): string | null {
  const annotation = field.node.typeAnnotation;
  if (!field.node.static || !t.isTSTypeAnnotation(annotation)) return null;
  const type = annotation.typeAnnotation;
  if (!t.isTSTypeReference(type) || !t.isTSQualifiedName(type.typeName))
    return null;
  if (
    !t.isIdentifier(type.typeName.left) ||
    type.typeName.right.name !== ANIMATED_COMPONENT
  )
    return null;
  if (!isRnAnimatedImport(field.scope, type.typeName.left.name)) return null;
  const owner = field.findParent(path => path.isClassDeclaration());
  if (!owner?.isClassDeclaration() || !owner.node.id) return null;
  const [component] = type.typeParameters?.params ?? [];
  return t.isTSTypeQuery(component) &&
    t.isIdentifier(component.exprName, { name: owner.node.id.name })
    ? owner.node.id.name
    : null;
}
// A kept class's static has the type of the adapter component assigned to it
export function retypeAssignedAnimatedStatics(
  program: NodePath<Program>,
): void {
  program.scope.crawl();
  program.traverse({
    ClassProperty(field) {
      const owner = animatedStaticOwner(field);
      const { key, typeAnnotation } = field.node;
      if (
        owner === null ||
        !t.isIdentifier(key) ||
        !t.isTSTypeAnnotation(typeAnnotation)
      )
        return;
      const name = assignedAnimatedValue(program, owner, key.name);
      if (name !== null)
        typeAnnotation.typeAnnotation = t.tsTypeQuery(t.identifier(name));
    },
  });
}
// RN takes the component type as `createAnimatedComponent<T>`, while the adapter takes props `P`
export function dropAnimatedComponentTypeArgs(
  program: NodePath<Program>,
): void {
  program.traverse({
    CallExpression(path) {
      if (!path.node.typeParameters || path.node.arguments.length === 0) return;
      const callee = path.node.callee;
      if (
        !t.isMemberExpression(callee, { computed: false }) ||
        !t.isIdentifier(callee.object) ||
        !t.isIdentifier(callee.property, { name: CREATE_ANIMATED_COMPONENT })
      )
        return;
      if (!isNativeImport(path.scope, callee.object.name, 'Animated')) return;
      path.node.typeParameters = null;
    },
  });
}

// `bindViewNames` emits tag strings, which `createAnimatedComponent` rejects
export function wrapNativeViewAnimatedArgs(
  program: NodePath<Program>,
  nativeLocals: ReadonlySet<string>,
  create: Identifier,
): void {
  if (nativeLocals.size === 0) return;
  const wrapCall = (
    path: NodePath<
      | import('@babel/types').CallExpression
      | import('@babel/types').OptionalCallExpression
    >,
  ): void => {
    const callee = path.node.callee;
    const isAnimatedCall =
      (t.isMemberExpression(callee, { computed: false }) ||
        t.isOptionalMemberExpression(callee, { computed: false })) &&
      t.isIdentifier(callee.property, { name: CREATE_ANIMATED_COMPONENT });
    if (!isAnimatedCall) return;
    const [first] = path.node.arguments;
    if (!t.isIdentifier(first) || !nativeLocals.has(first.name)) return;
    const props = path.scope.generateUidIdentifier('props');
    props.typeAnnotation = t.tsTypeAnnotation(t.tsObjectKeyword());
    path.node.arguments[0] = t.arrowFunctionExpression(
      [props],
      t.callExpression(t.cloneNode(create), [
        t.cloneNode(first),
        t.cloneNode(props),
      ]),
    );
  };
  program.traverse({
    CallExpression: wrapCall,
    OptionalCallExpression: wrapCall,
  });
}
