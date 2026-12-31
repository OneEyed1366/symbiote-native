import type { NodePath } from '@babel/traverse';
import type {
  ImportDeclaration,
  Statement,
  TSType,
  TSTypeQuery,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { importedType, optionalPropType } from './codegen.ts';
import { solidRefreshPropType } from './solid/refresh-prop-type.ts';
import { reactBindings } from './react-shapes.ts';
import { drawnName, REACT_TYPE } from './react-type-names.ts';

export const ANIMATED_REF = 'AnimatedRef';
const SOLID_HOST_ADAPTER = '@symbiote-native/solid';
const REFRESH_CONTROL_PROP = 'refreshControl';
const USE_ANIMATED_REF = 'useAnimatedRef';

// The adapter hook returns its own ref contract, so lower `AnimatedRef` imports to that type
export function animatedRefAliases(
  localNames: readonly string[],
  scope: NodePath<ImportDeclaration>['scope'],
  adapterPackage: string,
): Statement[] {
  if (localNames.length === 0) return [];
  const hook = scope.generateUidIdentifier(USE_ANIMATED_REF);
  const importHook = t.importDeclaration(
    [t.importSpecifier(t.cloneNode(hook), t.identifier(USE_ANIMATED_REF))],
    t.stringLiteral(adapterPackage),
  );
  importHook.importKind = 'type';
  const returnType = t.tsTypeReference(
    t.identifier('ReturnType'),
    t.tsTypeParameterInstantiation([t.tsTypeQuery(t.cloneNode(hook))]),
  );
  const aliases = localNames.map(name => {
    const target = t.tsTypeParameter(null, t.tsUnknownKeyword(), '_Target');
    return t.tsTypeAliasDeclaration(
      t.identifier(name),
      t.tsTypeParameterDeclaration([target]),
      t.cloneNode(returnType),
    );
  });
  return [importHook, ...aliases];
}

// The adapter supplies a runtime component, while the source namespace owns the instance type
export function separateAnimatedTypes(
  link: NodePath<ImportDeclaration>,
  keepValueQueries = false,
): void {
  const specifier = link.node.specifiers.find(item =>
    t.isImportDefaultSpecifier(item),
  );
  if (!specifier) return;
  const local = specifier.local.name;
  const alias = link.scope.generateUidIdentifier(`${local}Types`);
  let used = false;
  link.scope.getProgramParent().path.traverse({
    TSQualifiedName(path) {
      if (keepValueQueries && path.parentPath.isTSTypeQuery()) return;
      const left = path.get('left');
      if (!left.isIdentifier({ name: local })) return;
      if (left.scope.getBinding(local)?.path.node !== specifier) return;
      left.replaceWith(t.cloneNode(alias));
      used = true;
    },
  });
  if (!used) return;
  const types = t.importDeclaration(
    [t.importDefaultSpecifier(alias)],
    t.cloneNode(link.node.source),
  );
  types.importKind = 'type';
  link.insertBefore(types);
}

// `Reanimated.ScrollView` keeps its own props and handle on every target
export function isAnimatedScrollView(
  site: NodePath,
  name: TSTypeQuery['exprName'],
): boolean {
  if (!t.isTSQualifiedName(name) || !t.isIdentifier(name.left)) return false;
  if (name.right.name !== 'ScrollView') return false;
  const binding = site.scope.getBinding(name.left.name)?.path;
  if (!binding?.isImportDefaultSpecifier()) return false;
  const declaration = binding.parentPath.node;
  return (
    t.isImportDeclaration(declaration) &&
    declaration.source.value === 'react-native-reanimated'
  );
}

export function animatedScrollComponentProps(
  props: TSType,
  site: NodePath,
  hostAdapter: string,
): TSType {
  if (!t.isTSIntersectionType(props)) return props;
  const program = site.scope.getProgramParent().path;
  if (!program.isProgram()) return props;
  const react = reactBindings(program, true);
  const isScrollRef = props.types.some(part => {
    if (!t.isTSTypeReference(part)) return false;
    if (drawnName(part, react, site) !== REACT_TYPE.refAttributes) return false;
    const handle = part.typeParameters?.params[0];
    return (
      t.isTSTypeReference(handle) && isAnimatedScrollView(site, handle.typeName)
    );
  });
  if (!isScrollRef) return props;
  const isSolid = hostAdapter === SOLID_HOST_ADAPTER;
  const adapterPackage = hostAdapter.replace('/', '/reanimated/');
  const native = importedType(adapterPackage, 'AnimatedScrollViewProps');
  const excluded = [
    t.tsLiteralType(t.stringLiteral('ref')),
    t.tsLiteralType(t.stringLiteral('children')),
    t.tsLiteralType(t.stringLiteral('key')),
  ];
  if (isSolid)
    excluded.push(t.tsLiteralType(t.stringLiteral('refreshControl')));
  const replaced = t.tsUnionType([
    t.tsTypeOperator(t.cloneNode(native), 'keyof'),
    ...excluded,
  ]);
  const own = t.tsTypeReference(
    t.identifier('Omit'),
    t.tsTypeParameterInstantiation([props, replaced]),
  );
  const types = [own, native];
  if (isSolid) {
    types.push(optionalPropType(REFRESH_CONTROL_PROP, solidRefreshPropType()));
  }
  return t.tsIntersectionType(types);
}
