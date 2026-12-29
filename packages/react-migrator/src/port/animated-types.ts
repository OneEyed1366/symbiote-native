// Adapters export `Animated` as a value object, so `Animated.*` types lower to engine types
import type { NodePath, Scope } from '@babel/traverse';
import type { Program, TSType, TSTypeReference } from '@babel/types';
import { ENGINE } from '../oracle/runtime-mock.ts';
import { babelTypes as t } from '../source-graph.ts';
import { importedType } from './codegen.ts';
import { isNativeImport } from './native-value-imports.ts';
import { REACT_NATIVE_MODULE } from './vue-sfc/sfc-imports.ts';

// Operator/interpolation types map to `AnimatedWithChildren` so `AnimatedValue` stays assignable
const ANIMATED_ENGINE_TYPES: Readonly<Record<string, string>> = {
  Value: 'AnimatedValue',
  AnimatedValue: 'AnimatedValue',
  ValueXY: 'AnimatedValueXY',
  AnimatedValueXY: 'AnimatedValueXY',
  AnimatedColor: 'AnimatedColor',
  AnimatedNode: 'AnimatedNode',
  Animated: 'AnimatedNode',
  AnimatedWithChildren: 'AnimatedWithChildren',
  AnimatedInterpolation: 'AnimatedWithChildren',
  AnimatedAddition: 'AnimatedWithChildren',
  AnimatedSubtraction: 'AnimatedWithChildren',
  AnimatedMultiplication: 'AnimatedWithChildren',
  AnimatedDivision: 'AnimatedWithChildren',
  AnimatedModulo: 'AnimatedWithChildren',
  AnimatedDiffClamp: 'AnimatedWithChildren',
  AnimatedConfig: 'IAnimatedValueConfig',
  CompositeAnimation: 'ICompositeAnimation',
  TimingAnimationConfig: 'ITimingConfig',
  SpringAnimationConfig: 'ISpringConfig',
  DecayAnimationConfig: 'IDecayConfig',
  LoopAnimationConfig: 'ILoopAnimationConfig',
  ParallelConfig: 'IParallelConfig',
  InterpolationConfigType: 'IInterpolationConfig',
  ExtrapolateType: 'IExtrapolateType',
  EndResult: 'IEndResult',
  EndCallback: 'IEndCallback',
  ValueListenerCallback: 'IValueListener',
  EventConfig: 'IEventConfig',
  RgbaValue: 'IRgbaValue',
  AnimatedColorInputValue: 'IColorInput',
  Animation: 'IAnimation',
};

function isAnimatedNamespace(
  scope: Scope,
  node: TSTypeReference['typeName'],
): boolean {
  if (t.isIdentifier(node)) return isNativeImport(scope, node.name, 'Animated');
  if (
    !t.isTSQualifiedName(node) ||
    !t.isIdentifier(node.left) ||
    !t.isIdentifier(node.right, { name: 'Animated' })
  )
    return false;
  const binding = scope.getBinding(node.left.name)?.path;
  if (!binding?.isImportNamespaceSpecifier()) return false;
  const declaration = binding.parentPath.node;
  return (
    t.isImportDeclaration(declaration) &&
    declaration.source.value === REACT_NATIVE_MODULE
  );
}

function lowerAnimatedMember(
  member: string,
  firstTypeArg: TSType | undefined,
): TSType | null {
  const engineType = ANIMATED_ENGINE_TYPES[member];
  if (engineType !== undefined) return importedType(ENGINE, engineType);
  if (member === 'AnimatedProps' && firstTypeArg !== undefined) {
    // `IStyleProp<T>` already accepts `AnimatedNode` via `IWithAnimated<T>`
    return firstTypeArg;
  }
  if (
    (member === 'WithAnimatedValue' || member === 'WithAnimatedObject') &&
    firstTypeArg !== undefined
  ) {
    return t.tsUnionType([firstTypeArg, importedType(ENGINE, 'AnimatedNode')]);
  }
  return null;
}

function overriddenMethodNames(
  program: NodePath<Program>,
  superName: string,
): string[] | null {
  const names = new Set<string>();
  for (const statement of program.node.body) {
    const decl = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    if (
      !t.isClassDeclaration(decl) ||
      !t.isIdentifier(decl.superClass, { name: superName })
    )
      continue;
    for (const member of decl.body.body) {
      const isNamedMethod =
        t.isClassMethod(member) && !member.computed && member.kind === 'method';
      if (isNamedMethod && t.isIdentifier(member.key)) {
        names.add(member.key.name);
      }
    }
  }
  return names.has('addListener') ? [...names] : null;
}

function neverRestArgs() {
  const args = t.restElement(t.identifier('args'));
  args.typeAnnotation = t.tsTypeAnnotation(t.tsArrayType(t.tsNeverKeyword()));
  return args;
}

// `Omit` maps class methods to properties, which triggers TS2425 on overridden methods
// Re-declare non-`addListener` overridden names with method syntax so `super.*` stays valid
function superCastTypeFor(names: string[]): TSType {
  const base = importedType(ENGINE, 'AnimatedWithChildren');
  const keys = t.tsUnionType(
    names.map(name => t.tsLiteralType(t.stringLiteral(name))),
  );
  const omitted = t.tsTypeReference(
    t.identifier('Omit'),
    t.tsTypeParameterInstantiation([base, keys]),
  );
  const methods = names
    .filter(name => name !== 'addListener')
    .map(name =>
      t.tsMethodSignature(
        t.identifier(name),
        null,
        [neverRestArgs()],
        t.tsTypeAnnotation(t.tsVoidKeyword()),
      ),
    );
  const instance =
    methods.length > 0
      ? t.tsIntersectionType([omitted, t.tsTypeLiteral(methods)])
      : omitted;
  return t.tsConstructorType(
    null,
    [neverRestArgs()],
    t.tsTypeAnnotation(instance),
  );
}

function omitAddListenerFromSuperCast(program: NodePath<Program>): void {
  program.traverse({
    TSAsExpression(path) {
      const parent = path.parentPath;
      if (!parent.isVariableDeclarator() || !t.isIdentifier(parent.node.id))
        return;
      const typeNode = path.node.typeAnnotation;
      const isAnimatedWithChildren =
        t.isTSTypeQuery(typeNode) &&
        t.isTSQualifiedName(typeNode.exprName) &&
        t.isIdentifier(typeNode.exprName.right, {
          name: 'AnimatedWithChildren',
        }) &&
        isAnimatedNamespace(path.scope, typeNode.exprName.left);
      if (!isAnimatedWithChildren) return;
      const names = overriddenMethodNames(program, parent.node.id.name);
      if (names === null) return;
      path.node.typeAnnotation = superCastTypeFor(names);
    },
  });
}

export function retargetAnimatedTypes(program: NodePath<Program>): void {
  omitAddListenerFromSuperCast(program);
  program.traverse({
    TSTypeReference(path) {
      const { typeName, typeParameters } = path.node;
      if (!t.isTSQualifiedName(typeName)) return;
      if (!isAnimatedNamespace(path.scope, typeName.left)) return;
      const replacement = lowerAnimatedMember(
        typeName.right.name,
        typeParameters?.params[0],
      );
      if (replacement !== null) path.replaceWith(replacement);
    },
    TSImportType(path) {
      const { argument, qualifier, typeParameters } = path.node;
      if (
        argument.value !== REACT_NATIVE_MODULE ||
        !t.isTSQualifiedName(qualifier) ||
        !t.isIdentifier(qualifier.left, { name: 'Animated' })
      )
        return;
      const replacement = lowerAnimatedMember(
        qualifier.right.name,
        typeParameters?.params[0],
      );
      if (replacement !== null) path.replaceWith(replacement);
    },
  });
}
