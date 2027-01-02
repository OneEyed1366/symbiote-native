// The import and export statements of a ported module, the same for every target
import type { NodePath } from '@babel/traverse';
import type { ImportDeclaration, Program, Statement } from '@babel/types';
import {
  DEFAULT_EXPORT,
  babelTypes as t,
  importedNameOf,
  parseSource,
  resolveModule,
} from '../source-graph.ts';
import {
  includeNativeRefAliases,
  lowerNativeReferences,
} from './native-references.ts';
import { refuse } from './ledger.ts';
import { retargetReanimatedLink } from './reanimated-imports.ts';
import { useSibling } from './sibling-imports.ts';
import {
  type IModuleFile,
  retargetLibraryImports,
} from './library-import-split.ts';
import { useEngineCommands } from './native-commands.ts';
import { PORT_TARGET } from './targets.ts';
import { twinHooks } from './native-hook-twins.ts';
import { lowerAnimatedImports } from './native-value-imports.ts';
import {
  includeSpecBindingProps,
  isCodegenModule,
  isCodegenSpecFile,
  projectCodegenEvents,
  pruneCodegenProjections,
} from './native-prop-types.ts';
import { isLocalTypeReference } from './open-types.ts';
import { REACT_MODULE } from './react-shapes.ts';
import { dropHostAliases, retypeImportedHostRefs } from './react-types.ts';
export { retypeImportedHostRefs };
import {
  projectTouchableWithoutFeedbackProps,
  projectViewProps,
  projectViewSubsets,
} from './responder-event-types.ts';
import {
  isInType,
  isTypeSpecifier,
  keepReactTypes,
  markTypeOnlyExportSpecifiers,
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

export type { IModuleFile } from './library-import-split.ts';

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

const IMPORT_KEY = 'key';
const IMPORT_PROPERTY = 'property';

export { prependImports } from './prepend-imports.ts';

export function dirnameOf(outPath: string): string {
  const slash = outPath.lastIndexOf('/');
  return slash === -1 ? '' : outPath.slice(0, slash + 1);
}

const twinOf = (name: string, state: IPackageState): string =>
  state.typeTwins[name] ?? `I${name}`;

function retargetReactNative(
  declaration: NodePath<ImportDeclaration>,
  state: IPackageState,
  { isTypesOnly = false, retainedProps = new Set<string>() } = {},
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
  const types = declaration.node.specifiers.flatMap(specifier => {
    if (!isTypeSpecifier(declaration.node, specifier)) return [];
    const name = importedNameOf(specifier);
    const local = specifier.local.name;
    const refs = declaration.scope.getBinding(local)?.referencePaths;
    const queriesValue =
      refs?.length && refs.every(ref => ref.parentPath?.isTSTypeQuery());
    if (queriesValue && state.adapterExports.has(name))
      return [{ specifier, name }];
    const twin = twinOf(name, state);
    if (retainedProps.has(name) || !state.adapterTypes.has(twin)) return [];
    return [{ specifier, name: twin }];
  });
  if (values.length === 0 && types.length === 0) return;
  const source = t.stringLiteral(state.adapterModule);
  const twins = types.map(({ specifier, name }) =>
    t.importSpecifier(t.identifier(specifier.local.name), t.identifier(name)),
  );
  const typeImport = t.importDeclaration(twins, source);
  typeImport.importKind = TYPE_ONLY;
  const added = [
    ...(values.length > 0 ? [t.importDeclaration(values, source)] : []),
    ...(twins.length > 0 ? [typeImport] : []),
  ];
  const moved = new Set([...values, ...types.map(each => each.specifier)]);
  declaration.node.specifiers = declaration.node.specifiers.filter(
    each => !moved.has(each),
  );
  declaration.insertAfter(added);
  if (declaration.node.specifiers.length === 0) declaration.remove();
}

// A component's script is printed before the module's imports move, so its types move first
export function twinNativeTypes(
  module: IModuleFile,
  localComponents?: ReadonlySet<string>,
): void {
  const { program, state } = module;
  program.scope.crawl();
  includeNativeRefAliases(program, state.adapterModule);
  includeSpecBindingProps(program, module.file, state);
  retypeImportedHostRefs(program, module.file, state);
  lowerAnimatedImports(program, module.file, state, localComponents);
  lowerNativeReferences(program, state.adapterModule);
  const hasElementProps = state.typeTwins.ViewProps === 'IElementProps';
  if (!hasElementProps && !isCodegenSpecFile(program.node))
    projectViewSubsets(program, state.target);
  for (const statement of program.get('body')) {
    if (!statement.isImportDeclaration()) continue;
    if (statement.node.source.value !== REACT_NATIVE_MODULE) continue;
    markTypeOnlySpecifiers(statement);
    const angularAdapter = hasElementProps ? state.adapterModule : undefined;
    projectViewProps(
      statement,
      program,
      angularAdapter,
      state.target === PORT_TARGET.vueSfc ||
        state.target === PORT_TARGET.vueTsx,
    );
    retargetReactNative(statement, state, { isTypesOnly: true });
  }
  if (!hasElementProps)
    projectTouchableWithoutFeedbackProps(program, state.adapterModule);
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

function retainedPropsOf(
  imports: NodePath<ImportDeclaration>[],
  state: IPackageState,
): Set<string> {
  const retainedProps = new Set<string>();
  for (const statement of imports) {
    for (const specifier of statement.node.specifiers) {
      if (isTypeSpecifier(statement.node, specifier)) continue;
      const name = importedNameOf(specifier);
      if (
        retargetSource(REACT_NATIVE_MODULE, name, state) === REACT_NATIVE_MODULE
      )
        retainedProps.add(`${name}Props`);
    }
  }
  return retainedProps;
}

// A React port is upstream's own code: only what `react-native` ships moves to the adapter
export function retargetNativeImports(
  program: NodePath<Program>,
  state: IPackageState,
  file: string,
): void {
  includeSpecBindingProps(program, file, state);
  lowerNativeReferences(program, state.adapterModule);
  pruneUnusedImports(program);
  program.scope.crawl();
  useEngineCommands(program);
  // A wrapper can import its props before the component, under a different alias
  const imports: NodePath<ImportDeclaration>[] = [];
  for (const statement of program.get('body')) {
    if (!statement.isImportDeclaration()) continue;
    if (useSibling(statement, state)) continue;
    if (statement.node.source.value !== REACT_NATIVE_MODULE) continue;
    markTypeOnlySpecifiers(statement);
    imports.push(statement);
  }
  const retainedProps = retainedPropsOf(imports, state);
  for (const statement of imports) {
    if (!retainedProps.has('ViewProps')) projectViewProps(statement, program);
    retargetReactNative(statement, state, { retainedProps });
  }
  projectCodegenEvents({ file, program, state });
}

function exportListsFor(target: string, module: IModuleFile): Statement[] {
  const exported = module.state.exportsOf.get(target);
  if (exported === undefined)
    return refuse(`re-export of ${target}, which was not ported`);
  const source = portSpecifier(module.file, target, module.state);
  const named = (all: string[], kind: 'type' | 'value'): Statement[] => {
    // `export *` never hands on a default: only a line that names it does
    const names = [...new Set(all)].filter(name => name !== DEFAULT_EXPORT);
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
    const sfc =
      exported.componentFiles?.[name] ??
      sfcFileName(name, targetOut, module.state.sfcExtension);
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

export { retargetLibraryImports };

// Explicit `export {}` lines in a barrel shadow the names `export *` would hand on
function explicitExportNames(body: Statement[]): Set<string> {
  const named = body
    .filter(t.isExportNamedDeclaration)
    .flatMap(statement => [
      ...Object.keys(t.getOuterBindingIdentifiers(statement)),
      ...(t.isTSEnumDeclaration(statement.declaration)
        ? [statement.declaration.id.name]
        : []),
      ...statement.specifiers.flatMap(item =>
        t.isExportSpecifier(item)
          ? [
              t.isIdentifier(item.exported)
                ? item.exported.name
                : item.exported.value,
            ]
          : [],
      ),
    ]);
  return new Set(named);
}

// Star names already exported (explicitly or by an earlier star) are not re-emitted
function starExportStatements(
  target: string,
  module: IModuleFile,
  seen: Set<string>,
): Statement[] {
  const take = (name: string): boolean => {
    if (seen.has(name)) return false;
    seen.add(name);
    return true;
  };
  return exportListsFor(target, module).flatMap(statement => {
    if (!t.isExportNamedDeclaration(statement)) return [];
    statement.specifiers = statement.specifiers.filter(
      item =>
        t.isExportSpecifier(item) &&
        take(
          t.isIdentifier(item.exported)
            ? item.exported.name
            : item.exported.value,
        ),
    );
    return statement.specifiers.length > 0 ? [statement] : [];
  });
}

function rewriteStatement(
  statement: NodePath<Statement>,
  module: IModuleFile,
  starSeen: Set<string>,
): void {
  followRuneModule(statement.node, module);
  if (statement.isImportDeclaration()) {
    markTypeOnlySpecifiers(statement);
    if (useSibling(statement, module.state)) return;
    const source = statement.node.source.value;
    if (source === REACT_MODULE && statement.node.importKind !== TYPE_ONLY)
      keepReactTypes(statement);
    else if (source === REACT_NATIVE_MODULE)
      retargetReactNative(statement, module.state);
    else retargetReanimatedLink(statement, module.state.target);
    return;
  }
  if (statement.isExportNamedDeclaration()) {
    markTypeOnlyExportSpecifiers(statement);
    retargetReanimatedLink(statement, module.state.target);
    return;
  }
  if (!statement.isExportAllDeclaration()) return;
  const target = resolveModule(module.file, statement.node.source.value);
  if (target !== null)
    statement.replaceWithMultiple(
      starExportStatements(target, module, starSeen),
    );
}

export function rewriteImports(module: IModuleFile): void {
  const { program } = module;
  program.scope.crawl();
  useEngineCommands(program);
  const starSeen = explicitExportNames(program.node.body);
  for (const statement of program.get('body'))
    rewriteStatement(statement, module, starSeen);
  if (module.state.typeTwins.ViewProps !== 'IElementProps')
    projectTouchableWithoutFeedbackProps(program, module.state.adapterModule);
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
      const parent = path.parentPath.node;
      if (t.isTSQualifiedName(parent) && parent.right === path.node) return;
      if (path.parentPath.isTSTypeAliasDeclaration() && path.key === 'id')
        return;
      const { name } = path.node;
      const binding = path.scope.getBinding(name);
      const isLocal = binding !== undefined && binding.scope !== program.scope;
      // `typeof local` resolves a value binding even inside a type argument
      if (isLocal && path.parentPath.isTSTypeQuery()) return;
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
