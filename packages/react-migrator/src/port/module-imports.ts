// The import and export statements of a ported module, the same for every target
import type { NodePath } from '@babel/traverse';
import type { ImportDeclaration, Program, Statement } from '@babel/types';
import { babelTypes as t, importedNameOf, resolveModule } from '../source-graph.ts';
import { refuse } from './ledger.ts';
import { REACT_MODULE } from './react-shapes.ts';
import {
  REACT_NATIVE_MODULE,
  TYPE_ONLY,
  relativeSpecifier,
  retargetSource,
} from './vue-sfc/sfc-imports.ts';
import type { IPackageState } from './vue-sfc/sfc-imports.ts';

export type IModuleFile = { file: string; program: NodePath<Program>; state: IPackageState; outPath: string };

// A framework's value names and type names, each as one import line from `source`
export function frameworkImportLines(names: Iterable<string>, typeNames: ReadonlySet<string>, source: string) {
  const all = [...names].sort();
  const values = all.filter((name) => !typeNames.has(name));
  const types = all.filter((name) => typeNames.has(name));
  return [
    ...(values.length > 0 ? [`import { ${values.join(', ')} } from '${source}';`] : []),
    ...(types.length > 0 ? [`import type { ${types.join(', ')} } from '${source}';`] : []),
  ];
}

export function dirnameOf(outPath: string): string {
  const slash = outPath.lastIndexOf('/');
  return slash === -1 ? '' : outPath.slice(0, slash + 1);
}

const isInType = (reference: NodePath): boolean =>
  reference.findParent((parent) => parent.isTSType() || parent.isTSExpressionWithTypeArguments()) !== null;

// A specifier no value reads is used as a type only, which `verbatimModuleSyntax` makes explicit
function markTypeOnlySpecifiers(declaration: NodePath<ImportDeclaration>): void {
  if (declaration.node.importKind === TYPE_ONLY) return;
  for (const specifier of declaration.node.specifiers) {
    if (!t.isImportSpecifier(specifier) || specifier.importKind === TYPE_ONLY) continue;
    const references = declaration.scope.getBinding(specifier.local.name)?.referencePaths ?? [];
    if (references.every(isInType)) specifier.importKind = TYPE_ONLY;
  }
}

type IImportSpecifiers = ImportDeclaration['specifiers'];

function isTypeSpecifier(declaration: ImportDeclaration, specifier: IImportSpecifiers[number]) {
  const isTypeKind = t.isImportSpecifier(specifier) && specifier.importKind === TYPE_ONLY;
  return declaration.importKind === TYPE_ONLY || isTypeKind;
}

type IImportSpecifier = IImportSpecifiers[number];

const twinOf = (specifier: IImportSpecifier, state: IPackageState): string => {
  const name = importedNameOf(specifier);
  return state.typeTwins[name] ?? `I${name}`;
};

function retargetReactNative(declaration: NodePath<ImportDeclaration>, state: IPackageState) {
  const values = declaration.node.specifiers.filter((specifier) => {
    const target = retargetSource(REACT_NATIVE_MODULE, importedNameOf(specifier), state);
    return !isTypeSpecifier(declaration.node, specifier) && target !== REACT_NATIVE_MODULE;
  });
  // A react-native type comes from the adapter's twin of it, under its old local name
  const types = declaration.node.specifiers.filter((specifier) => {
    const isType = isTypeSpecifier(declaration.node, specifier);
    return isType && state.adapterTypes.has(twinOf(specifier, state));
  });
  if (values.length === 0 && types.length === 0) return;
  const source = t.stringLiteral(state.adapterModule);
  const twins = types.map((specifier) =>
    t.importSpecifier(t.identifier(specifier.local.name), t.identifier(twinOf(specifier, state))),
  );
  const typeImport = t.importDeclaration(twins, source);
  typeImport.importKind = TYPE_ONLY;
  const added = [...(values.length > 0 ? [t.importDeclaration(values, source)] : []), ...(twins.length > 0 ? [typeImport] : [])];
  const moved = new Set([...values, ...types]);
  declaration.node.specifiers = declaration.node.specifiers.filter((each) => !moved.has(each));
  declaration.insertAfter(added);
  if (declaration.node.specifiers.length === 0) declaration.remove();
}

// A React port is upstream's own code: only what `react-native` ships moves to the adapter
export function retargetNativeImports(program: NodePath<Program>, state: IPackageState): void {
  program.scope.crawl();
  for (const statement of program.get('body')) {
    if (!statement.isImportDeclaration()) continue;
    if (statement.node.source.value !== REACT_NATIVE_MODULE) continue;
    markTypeOnlySpecifiers(statement);
    retargetReactNative(statement, state);
  }
}

function exportListsFor(target: string, module: IModuleFile): Statement[] {
  const exported = module.state.exportsOf.get(target);
  if (exported === undefined) return refuse(`re-export of ${target}, which was not ported`);
  const source = relativeSpecifier(module.outPath, module.state.outPathOf(target)).replace(/\.ts$/, '');
  const named = (names: string[], kind: 'type' | 'value'): Statement[] => {
    if (names.length === 0) return [];
    const specifiers = names.map((name) => t.exportSpecifier(t.identifier(name), t.identifier(name)));
    const statement = t.exportNamedDeclaration(null, specifiers, t.stringLiteral(source));
    statement.exportKind = kind;
    return [statement];
  };
  const targetDir = dirnameOf(module.state.outPathOf(target));
  const components = exported.components.map((name) => {
    const file = relativeSpecifier(module.outPath, `${targetDir}${name}${module.state.sfcExtension}`);
    const specifier = t.exportSpecifier(t.identifier('default'), t.identifier(name));
    return t.exportNamedDeclaration(null, [specifier], t.stringLiteral(file));
  });
  return [...named(exported.values, 'value'), ...named(exported.types, TYPE_ONLY), ...components];
}

export function rewriteImports(module: IModuleFile): void {
  const { program } = module;
  program.scope.crawl();
  for (const statement of program.get('body')) {
    if (statement.isImportDeclaration()) {
      markTypeOnlySpecifiers(statement);
      const source = statement.node.source.value;
      const isReactValue = source === REACT_MODULE && statement.node.importKind !== TYPE_ONLY;
      if (isReactValue) statement.remove();
      else if (source === REACT_NATIVE_MODULE) retargetReactNative(statement, module.state);
      continue;
    }
    if (!statement.isExportAllDeclaration()) continue;
    const target = resolveModule(module.file, statement.node.source.value);
    if (target !== null) statement.replaceWithMultiple(exportListsFor(target, module));
  }
}

export function pruneUnusedImports(program: NodePath<Program>): void {
  // Babel's scope misses a type used inside an `interface` body, so every name in the file counts
  const names = new Set<string>();
  program.traverse({
    ImportDeclaration: (path) => path.skip(),
    Identifier: (path) => {
      names.add(path.node.name);
    },
    // `<Label />` and `<Lib.Row />` read `Label` and `Lib` through a JSX name only
    JSXOpeningElement: (path) => {
      let { name } = path.node;
      while (t.isJSXMemberExpression(name)) name = name.object;
      if (t.isJSXIdentifier(name)) names.add(name.name);
    },
  });
  for (const statement of program.get('body')) {
    if (!statement.isImportDeclaration() || statement.node.specifiers.length === 0) continue;
    const used = statement.node.specifiers.filter((specifier) => names.has(specifier.local.name));
    if (used.length === 0) statement.remove();
    else statement.node.specifiers = used;
  }
}
