import type { NodePath } from '@babel/traverse';
import type { ImportDeclaration, Statement, TSType } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';

const RENAMED_IMPORTS = new Map([
  ['react', new Map([['Node', 'ReactNode']])],
  [
    'react-native/Libraries/Types/CoreEventTypes',
    new Map([['SyntheticEvent', 'NativeSyntheticEvent']]),
  ],
]);
const STYLE_SHEETS: ReadonlySet<string> = new Set([
  'react-native/Libraries/StyleSheet/StyleSheet',
  'StyleSheet',
]);
const STYLE_PROPS = new Map([
  ['ViewStyleProp', 'ViewStyle'],
  ['TextStyleProp', 'TextStyle'],
  ['ImageStyleProp', 'ImageStyle'],
]);
const TYPES_ONLY: ImportDeclaration['importKind'] = 'type';
const fromReactNative = (name: string, args: TSType[] | null = null): TSType =>
  t.tsImportType(
    t.stringLiteral('react-native'),
    t.identifier(name),
    args && t.tsTypeParameterInstantiation(args),
  );

function declareStyleProps(path: NodePath<ImportDeclaration>): void {
  const aliases: Statement[] = [];
  const kept = path.node.specifiers.filter(specifier => {
    const imported = t.isImportSpecifier(specifier) ? specifier.imported : null;
    const style = t.isIdentifier(imported)
      ? STYLE_PROPS.get(imported.name)
      : undefined;
    if (style === undefined) return true;
    const type = fromReactNative('StyleProp', [fromReactNative(style)]);
    aliases.push(
      t.tsTypeAliasDeclaration(t.identifier(specifier.local.name), null, type),
    );
    return false;
  });
  path.node.specifiers = kept;
  if (path.node.importKind === TYPES_ONLY)
    path.node.source = t.stringLiteral('react-native');
  path.insertAfter(aliases);
  if (kept.length === 0) path.remove();
}

// Keep import renaming apart from type conversion so each module has one job
export function convertFlowImport(path: NodePath<ImportDeclaration>): void {
  const source = path.node.source.value;
  if (STYLE_SHEETS.has(source)) declareStyleProps(path);
  const renamed = RENAMED_IMPORTS.get(source);
  for (const specifier of renamed ? path.node.specifiers : []) {
    if (!t.isImportSpecifier(specifier) || !t.isIdentifier(specifier.imported))
      continue;
    const name = renamed?.get(specifier.imported.name);
    if (name !== undefined) specifier.imported = t.identifier(name);
  }
}
