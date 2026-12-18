// The import and export statements of a ported module, the same for every target
import type { NodePath } from '@babel/traverse';
import type {
  ExportNamedDeclaration,
  ImportDeclaration,
  Program,
  Statement,
} from '@babel/types';
import {
  DEFAULT_EXPORT,
  babelTypes as t,
  importedNameOf,
  parseSource,
  resolveModule,
} from '../source-graph.ts';
import { refuse } from './ledger.ts';
import {
  HOST_LIBRARY,
  LIBRARY_SPECIFIERS,
  expoGoPath,
  hookFileOf,
  isExpoGoName,
  libraryHomeOf,
  libraryOutPath,
} from './library-hooks.ts';
import { useEngineCommands } from './native-commands.ts';
import { twinHooks } from './native-hook-twins.ts';
import {
  lowerAnimatedImports,
  lowerImageAssets,
  stringifyPlatformVersion,
} from './native-value-imports.ts';
import {
  isCodegenModule,
  projectCodegenEvents,
  pruneCodegenProjections,
} from './native-prop-types.ts';
import { isLocalTypeReference } from './open-types.ts';
import { REACT_MODULE } from './react-shapes.ts';
import { dropHostAliases } from './react-types.ts';
import {
  forwardResponderEventTypes,
  projectViewProps,
  projectViewSubsets,
} from './responder-event-types.ts';
import {
  isInType,
  isTypeSpecifier,
  keepReactTypes,
  markTypeOnlySpecifiers,
} from './type-imports.ts';
import {
  REACT_NATIVE_MODULE,
  TYPE_ONLY,
  portSpecifier,
  reExportStatics,
  relativeSpecifier,
  retargetSource,
  runeSpecifier,
  sfcFileName,
} from './vue-sfc/sfc-imports.ts';
import type { IPackageState } from './vue-sfc/sfc-imports.ts';

export type IModuleFile = {
  file: string;
  program: NodePath<Program>;
  state: IPackageState;
  outPath: string;
};

// A framework's value names and type names, each as one import line from `source`
export function frameworkImportLines(
  names: Iterable<string>,
  typeNames: ReadonlySet<string>,
  source: string,
) {
  const all = [...names].sort();
  const values = all.filter(name => !typeNames.has(name));
  const types = all.filter(name => typeNames.has(name));
  return [
    ...(values.length > 0
      ? [`import { ${values.join(', ')} } from '${source}';`]
      : []),
    ...(types.length > 0
      ? [`import type { ${types.join(', ')} } from '${source}';`]
      : []),
  ];
}

// Import lines written as text, put at the top of the module
export function prependImports(
  program: NodePath<Program>,
  lines: string[],
): void {
  if (lines.length === 0) return;
  const parsed = parseSource(lines.join('\n'), 'imports.ts');
  program.unshiftContainer('body', parsed.program.body);
}

export function dirnameOf(outPath: string): string {
  const slash = outPath.lastIndexOf('/');
  return slash === -1 ? '' : outPath.slice(0, slash + 1);
}

const twinOf = (name: string, state: IPackageState): string =>
  state.typeTwins[name] ?? `I${name}`;

function retargetReactNative(
  declaration: NodePath<ImportDeclaration>,
  state: IPackageState,
  { isTypesOnly = false } = {},
) {
  if (!isTypesOnly) twinHooks(declaration, state);
  const moving = isTypesOnly ? [] : declaration.node.specifiers;
  const values = moving.filter(specifier => {
    const target = retargetSource(
      REACT_NATIVE_MODULE,
      importedNameOf(specifier),
      state,
    );
    return (
      !isTypeSpecifier(declaration.node, specifier) &&
      target !== REACT_NATIVE_MODULE
    );
  });
  // A react-native type comes from the adapter's twin of it, under its old local name
  const types = declaration.node.specifiers.filter(specifier => {
    const isType = isTypeSpecifier(declaration.node, specifier);
    return (
      isType && state.adapterTypes.has(twinOf(importedNameOf(specifier), state))
    );
  });
  if (values.length === 0 && types.length === 0) return;
  const source = t.stringLiteral(state.adapterModule);
  const twins = types.map(specifier =>
    t.importSpecifier(
      t.identifier(specifier.local.name),
      t.identifier(twinOf(importedNameOf(specifier), state)),
    ),
  );
  const typeImport = t.importDeclaration(twins, source);
  typeImport.importKind = TYPE_ONLY;
  const added = [
    ...(values.length > 0 ? [t.importDeclaration(values, source)] : []),
    ...(twins.length > 0 ? [typeImport] : []),
  ];
  const moved = new Set([...values, ...types]);
  declaration.node.specifiers = declaration.node.specifiers.filter(
    each => !moved.has(each),
  );
  declaration.insertAfter(added);
  if (declaration.node.specifiers.length === 0) declaration.remove();
}

// What our package calls a name upstream wrote: that name, else its `I` form
const spelledBy = (exported: ReadonlySet<string>, name: string): string =>
  !exported.has(name) && exported.has(`I${name}`) ? `I${name}` : name;

// A type read off `import * as NS` as `NS.Name` is renamed in place
function renameNamespaceTypes(
  declaration: NodePath<ImportDeclaration>,
  exported: ReadonlySet<string>,
): void {
  const namespaces = new Set<string>();
  for (const specifier of declaration.node.specifiers) {
    if (t.isImportNamespaceSpecifier(specifier))
      namespaces.add(specifier.local.name);
  }
  if (namespaces.size === 0) return;
  // Babel's scope lists no reference made from a type position, so the program is walked
  declaration.parentPath.traverse({
    TSQualifiedName(path) {
      const { left, right } = path.node;
      if (t.isIdentifier(left) && namespaces.has(left.name))
        right.name = spelledBy(exported, right.name);
    },
  });
}

// A type the sibling leaves out, as a web-only field's, is typed `object` where it was used
function typeMissingAsUnknown(
  declaration: NodePath<ImportDeclaration>,
  exported: ReadonlySet<string>,
): void {
  const missing = new Set<string>();
  declaration.node.specifiers = declaration.node.specifiers.filter(
    specifier => {
      const isMissing =
        t.isImportSpecifier(specifier) &&
        isTypeSpecifier(declaration.node, specifier) &&
        !exported.has(importedNameOf(specifier));
      if (isMissing) missing.add(specifier.local.name);
      return !isMissing;
    },
  );
  if (missing.size === 0) return;
  declaration.parentPath.traverse({
    TSTypeReference(path) {
      const { typeName } = path.node;
      if (t.isIdentifier(typeName) && missing.has(typeName.name))
        path.replaceWith(t.tsObjectKeyword());
    },
  });
}

// A package of ours already ported by hand is imported where upstream's own was
// A name it spells `IName` is imported as that, under the name upstream wrote
// Answers whether the import is gone, with nothing left in it to take
function useSibling(
  declaration: NodePath<ImportDeclaration>,
  state: IPackageState,
): boolean {
  const ours = state.siblings[declaration.node.source.value];
  if (ours === undefined) return false;
  declaration.node.source = t.stringLiteral(ours);
  const exported = state.siblingExports[ours];
  for (const specifier of declaration.node.specifiers) {
    if (t.isImportSpecifier(specifier))
      specifier.imported = t.identifier(
        spelledBy(exported, importedNameOf(specifier)),
      );
  }
  renameNamespaceTypes(declaration, exported);
  const before = declaration.node.specifiers.length;
  typeMissingAsUnknown(declaration, exported);
  const isEmptied = before > 0 && declaration.node.specifiers.length === 0;
  if (isEmptied) declaration.remove();
  return isEmptied;
}

// A component's script is printed before the module's imports move, so its types move first
export function twinNativeTypes(module: IModuleFile): void {
  const { program, state } = module;
  program.scope.crawl();
  lowerAnimatedImports(program, module.file, state);
  stringifyPlatformVersion(program);
  lowerImageAssets(program);
  forwardResponderEventTypes(program);
  const hasElementProps = state.typeTwins.ViewProps === 'IElementProps';
  if (!hasElementProps && !isCodegenModule(program.node))
    projectViewSubsets(program);
  for (const statement of program.get('body')) {
    if (!statement.isImportDeclaration()) continue;
    if (statement.node.source.value !== REACT_NATIVE_MODULE) continue;
    markTypeOnlySpecifiers(statement);
    if (hasElementProps)
      projectViewProps(statement, program, state.adapterModule);
    retargetReactNative(statement, state, { isTypesOnly: true });
  }
  // `import('react-native').Name` is how a converted Flow style type reaches for one
  program.traverse({
    TSImportType({ node }) {
      const { argument, qualifier } = node;
      if (argument.value !== REACT_NATIVE_MODULE || !t.isIdentifier(qualifier))
        return;
      const twin = twinOf(qualifier.name, state);
      if (!state.adapterTypes.has(twin)) return;
      node.argument = t.stringLiteral(state.adapterModule);
      node.qualifier = t.identifier(twin);
    },
  });
  projectCodegenEvents(module);
}

// A React port is upstream's own code: only what `react-native` ships moves to the adapter
export function retargetNativeImports(
  program: NodePath<Program>,
  state: IPackageState,
): void {
  stringifyPlatformVersion(program);
  lowerImageAssets(program);
  forwardResponderEventTypes(program);
  pruneUnusedImports(program);
  program.scope.crawl();
  useEngineCommands(program);
  for (const statement of program.get('body')) {
    if (!statement.isImportDeclaration()) continue;
    if (useSibling(statement, state)) continue;
    if (statement.node.source.value !== REACT_NATIVE_MODULE) continue;
    markTypeOnlySpecifiers(statement);
    projectViewProps(statement, program);
    retargetReactNative(statement, state);
  }
}

function exportListsFor(target: string, module: IModuleFile): Statement[] {
  const exported = module.state.exportsOf.get(target);
  if (exported === undefined)
    return refuse(`re-export of ${target}, which was not ported`);
  const source = portSpecifier(module.file, target, module.state);
  const named = (all: string[], kind: 'type' | 'value'): Statement[] => {
    // `export *` never hands on a default: only a line that names it does
    const names = all.filter(name => name !== DEFAULT_EXPORT);
    if (names.length === 0) return [];
    const specifiers = names.map(name =>
      t.exportSpecifier(t.identifier(name), t.identifier(name)),
    );
    const statement = t.exportNamedDeclaration(
      null,
      specifiers,
      t.stringLiteral(source),
    );
    statement.exportKind = kind;
    return [statement];
  };
  const targetOut = module.state.outPathOf(target);
  const components = exported.components.map(name => {
    const sfc = sfcFileName(name, targetOut, module.state.sfcExtension);
    const file = relativeSpecifier(
      module.outPath,
      `${dirnameOf(targetOut)}${sfc}`,
    );
    const specifier = t.exportSpecifier(
      t.identifier('default'),
      t.identifier(name),
    );
    return t.exportNamedDeclaration(null, [specifier], t.stringLiteral(file));
  });
  return [
    ...named(exported.values, 'value'),
    ...named(exported.types, TYPE_ONLY),
    ...components,
  ];
}

// An import or a re-export of a module that moved to a rune file follows it there
function followRuneModule(statement: Statement, module: IModuleFile): void {
  const isSourced =
    t.isImportDeclaration(statement) || t.isExportNamedDeclaration(statement);
  if (!isSourced || !statement.source) return;
  const moved = runeSpecifier(
    module.file,
    statement.source.value,
    module.state,
  );
  if (moved !== null) statement.source = t.stringLiteral(moved);
}

type ILibraryLink = ImportDeclaration | ExportNamedDeclaration;
type ILinkSpecifier = ILibraryLink['specifiers'][number];

// Where a port takes one name of a library import from
function homeOf(
  specifier: ILinkSpecifier,
  link: ILibraryLink,
  module: IModuleFile,
): string {
  const written = link.source?.value ?? '';
  const { library } = module.state;
  if (library === null) return written;
  // The name the source module has for it, empty for a default or a namespace
  const imported = t.isImportSpecifier(specifier)
    ? importedNameOf(specifier)
    : '';
  const name = t.isExportSpecifier(specifier) ? specifier.local.name : imported;
  // `type` sits on the whole statement or on the one specifier, for an import and a re-export alike
  const isValue = ![link, specifier].some(
    node =>
      ('importKind' in node && node.importKind === TYPE_ONLY) ||
      ('exportKind' in node && node.exportKind === TYPE_ONLY),
  );
  if (isValue && isExpoGoName(library, name)) {
    return portSpecifier(module.file, expoGoPath(library), module.state);
  }
  const hookFile = isValue ? hookFileOf(library, name) : null;
  if (hookFile !== null)
    return portSpecifier(module.file, hookFile, module.state);
  return library.declaredIn.has(name) ? HOST_LIBRARY : written;
}

// One statement per place its names now come from
function splitLibraryLink(
  statement: NodePath<ILibraryLink>,
  module: IModuleFile,
): void {
  const { node } = statement;
  const homes = node.specifiers.map(specifier =>
    homeOf(specifier, node, module),
  );
  if (homes.every(home => home === node.source?.value)) return;
  const parts = [...new Set(homes)].map(home => {
    const part = t.cloneNode(node);
    part.source = t.stringLiteral(home);
    for (let at = homes.length - 1; at >= 0; at--) {
      if (homes[at] !== home) part.specifiers.splice(at, 1);
    }
    return part;
  });
  statement.replaceWithMultiple(parts);
}

const isLibraryLink = (
  statement: NodePath<Statement>,
): statement is NodePath<ILibraryLink> =>
  (statement.isImportDeclaration() || statement.isExportNamedDeclaration()) &&
  LIBRARY_SPECIFIERS.has(statement.node.source?.value ?? '');

export function retargetLibraryImports(module: IModuleFile): void {
  const { library } = module.state;
  // A borrowed file reads the rest from the library: a second copy of a type is a second type
  const isBorrowed =
    library !== null && libraryOutPath(library, module.file) !== null;
  for (const statement of module.program.get('body')) {
    if (isLibraryLink(statement)) {
      splitLibraryLink(statement, module);
    } else if (isBorrowed && statement.isImportDeclaration()) {
      const target = resolveModule(module.file, statement.node.source.value);
      if (target !== null && !library.hookFiles.has(target)) {
        statement.node.source = t.stringLiteral(libraryHomeOf(target));
      }
    }
  }
}

export function rewriteImports(module: IModuleFile): void {
  const { program } = module;
  program.scope.crawl();
  useEngineCommands(program);
  for (const statement of program.get('body')) {
    followRuneModule(statement.node, module);
    if (statement.isImportDeclaration()) {
      markTypeOnlySpecifiers(statement);
      if (useSibling(statement, module.state)) continue;
      const source = statement.node.source.value;
      const isReactValue =
        source === REACT_MODULE && statement.node.importKind !== TYPE_ONLY;
      if (isReactValue) keepReactTypes(statement);
      else if (source === REACT_NATIVE_MODULE)
        retargetReactNative(statement, module.state);
      continue;
    }
    if (!statement.isExportAllDeclaration()) continue;
    const target = resolveModule(module.file, statement.node.source.value);
    if (target !== null)
      statement.replaceWithMultiple(exportListsFor(target, module));
  }
  reExportStatics(program, module.file, module.state);
  retargetLibraryImports(module);
}

export function pruneUnusedImports(program: NodePath<Program>): void {
  // First, so the import such an alias alone used goes with it
  dropHostAliases(program);
  // Babel can miss type references inside interfaces, so keep those names even without a binding
  const names = new Set<string>();
  program.traverse({
    ImportDeclaration: path => path.skip(),
    // `import('x').Name` reads no import of this file
    ReferencedIdentifier: path => {
      if (path.parentPath.isTSImportType() || isLocalTypeReference(path))
        return;
      if (path.parentPath.isTSTypeAliasDeclaration() && path.key === 'id')
        return;
      const { name } = path.node;
      const binding = path.scope.getBinding(name);
      const isLocal = binding !== undefined && binding.scope !== program.scope;
      if (!isLocal || isInType(path)) names.add(name);
    },
  });
  pruneCodegenProjections(program, names);
  for (const statement of program.get('body')) {
    if (
      !statement.isImportDeclaration() ||
      statement.node.specifiers.length === 0
    )
      continue;
    const used = statement.node.specifiers.filter(specifier =>
      names.has(specifier.local.name),
    );
    if (used.length === 0) statement.remove();
    else statement.node.specifiers = used;
  }
}
