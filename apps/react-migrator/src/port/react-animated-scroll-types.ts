import type { NodePath } from '@babel/traverse';
import type { Program, TSType, TSTypeReference } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { isAnimatedScrollView } from './animated-scroll-types.ts';
import { importedType } from './codegen.ts';
import {
  reactBindings,
  TYPE_ONLY,
  type IReactBindings,
} from './react-shapes.ts';
import { drawnName } from './react-type-names.ts';
import { PROPS_OF } from './react-types.ts';
import { retargetReanimatedLink } from './reanimated-imports.ts';
import { REANIMATED_MODULE } from './reanimated-package.ts';
import { PORT_TARGET } from './targets.ts';

export { lowerAnimatedNativeTags } from './animated-native-tag.ts';

function removeUnusedAnimatedTypes(
  program: NodePath<Program>,
  changed: ReadonlySet<string>,
): void {
  program.scope.crawl();
  for (const name of changed) {
    const binding = program.scope.getBinding(name);
    if (
      !binding ||
      binding.referenced ||
      !binding.path.isImportDefaultSpecifier()
    )
      continue;
    const declaration = binding.path.parentPath;
    if (!declaration.isImportDeclaration()) continue;
    binding.path.remove();
    if (declaration.node.specifiers.length === 0) {
      declaration.node.importKind = TYPE_ONLY;
      declaration.remove();
    }
  }
}

function animatedScrollPropsType(): TSType {
  const props = importedType(
    '@symbiote-native/reanimated/react',
    'AnimatedScrollViewProps',
  );
  const withoutRef = t.tsTypeReference(
    t.identifier('Omit'),
    t.tsTypeParameterInstantiation([
      props,
      t.tsLiteralType(t.stringLiteral('ref')),
    ]),
  );
  return t.tsIntersectionType([
    withoutRef,
    importedType('react', 'RefAttributes', t.tsAnyKeyword()),
  ]);
}

function retargetScrollProps(
  path: NodePath<TSTypeReference>,
  react: IReactBindings,
  changed: Set<string>,
): void {
  const query = path.node.typeParameters?.params[0];
  if (!t.isTSTypeQuery(query) || !isAnimatedScrollView(path, query.exprName))
    return;
  if (drawnName(path.node, react, path) !== PROPS_OF) return;
  if (
    t.isTSQualifiedName(query.exprName) &&
    t.isIdentifier(query.exprName.left)
  ) {
    changed.add(query.exprName.left.name);
  }
  path.replaceWith(animatedScrollPropsType());
}

export function retargetReactAnimatedScrollTypes(
  program: NodePath<Program>,
): void {
  program.scope.crawl();
  const changed = new Set<string>();
  const react = reactBindings(program, true);
  program.traverse({
    TSTypeReference: path => retargetScrollProps(path, react, changed),
    TSQualifiedName(path) {
      if (!isAnimatedScrollView(path, path.node)) return;
      if (!path.parentPath.isTSTypeReference()) return;
      if (t.isIdentifier(path.node.left)) changed.add(path.node.left.name);
      path.parentPath.replaceWith(
        t.tsImportType(
          t.stringLiteral(REANIMATED_MODULE),
          t.tsQualifiedName(
            t.identifier('default'),
            t.identifier('ScrollView'),
          ),
        ),
      );
    },
  });
  removeUnusedAnimatedTypes(program, changed);
  for (const statement of program.get('body')) {
    if (
      statement.isImportDeclaration() ||
      statement.isExportNamedDeclaration()
    ) {
      retargetReanimatedLink(statement, PORT_TARGET.react);
    }
  }
}
