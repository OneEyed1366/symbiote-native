// One source file of the package as a `.ts` module plus one `.vue` per component it declares
import type { NodePath } from '@babel/traverse';
import type {
  ExportNamedDeclaration,
  Program,
  Statement,
  StringLiteral,
} from '@babel/types';
import { babelTypes as t, parseFile, someNode } from '../../source-graph.ts';
import { lowerAnimatedNativeTags } from '../animated-native-tag.ts';
import { printJavaScript, printModule } from '../codegen.ts';
import type { IPortEntry } from '../ledger.ts';
import {
  frameworkImportLines,
  prependImports,
  pruneUnusedImports,
  rewriteImports,
  twinNativeTypes,
} from '../module-imports.ts';
import { acceptIgnoredProps, targetRun } from '../printers.ts';
import { retargetPressHandlers } from '../react/press-handler.ts';
import {
  runtimeImportLines,
  addFlowRuntime,
  lowerLazyDrawer,
} from '../runtime-files.ts';
import {
  inlineAwareTagResolver,
  lowerInlineNativeDeclarations,
} from '../port-tag-resolver.ts';
import { portTsxSites } from '../vue-tsx/sites.ts';
import type { ITagOfFor } from '../vue-tsx/sites.ts';
import {
  lowerJsxHelper,
  lowerKeptClass,
  retypeInstances,
} from '../kept-classes.ts';
import { VUE_RUNTIME, VUE_TYPE_APIS, hookInputTypes } from './hooks.ts';
import type { IPortRuntime } from './hooks.ts';
import { lowerDefaultContexts } from './default-context.ts';
import { lowerContextUses } from './react-use.ts';
import { TS_EXTENSION, portSites } from './sites.ts';
import type { IFileScope, ISfcOutput } from './sites.ts';
import {
  RUNE_EXTENSION,
  TYPE_ONLY,
  alignStaticImports,
  isListedExport,
  sfcFileName,
  typeDeclarationOf,
  unreadTypes,
} from './sfc-imports.ts';
import type { IFileExports, IPackageState } from './sfc-imports.ts';
import {
  declaredName,
  guarded,
  hoistReactForms,
  portStatement,
  programOf,
  reactBindings,
  retypeComponent,
} from './statements.ts';
import type { IFileRun } from './statements.ts';

const TSX_EXTENSION = '.tsx';
// How a re-export names a rune module, which also ends with the extension of a component
const RUNE_MODULE = RUNE_EXTENSION.slice(0, -TS_EXTENSION.length);

export type IPortedFile = {
  outPath: string;
  moduleCode: string | null;
  sfcs: ISfcOutput[];
  exports: IFileExports;
  entries: IPortEntry[];
  runtime: Set<IPortRuntime>;
};

// A name a component imports from the module is exported for it, and kept out of the package API
function exportInternals(
  program: NodePath<Program>,
  internals: Set<string>,
): void {
  // A type only a component named has no reader left, and tsc refuses an unused one
  for (const name of unreadTypes(program.node)) internals.add(name);
  for (const name of internals) {
    const declaration =
      typeDeclarationOf(program, name) ?? program.scope.getBinding(name)?.path;
    const statement = declaration?.isVariableDeclarator()
      ? declaration.parentPath
      : declaration;
    const isExported =
      statement?.isExportNamedDeclaration() ||
      statement?.parentPath?.isExportNamedDeclaration() ||
      isListedExport(program.node, name);
    if (!statement?.isDeclaration() || isExported) {
      internals.delete(name);
      continue;
    }
    statement.replaceWith(t.exportNamedDeclaration(statement.node));
  }
}

const isTypeDeclaration = (statement: Statement): boolean => {
  const declaration = t.isExportNamedDeclaration(statement)
    ? statement.declaration
    : statement;
  return (
    (t.isExportNamedDeclaration(statement) &&
      statement.exportKind === TYPE_ONLY) ||
    t.isTSTypeAliasDeclaration(declaration) ||
    t.isTSInterfaceDeclaration(declaration)
  );
};

// A component the module still reads, as `Object.assign(Box, statics)` does, comes back by import
function addModuleImports(scope: IFileScope, sfcs: ISfcOutput[]): void {
  const { run, outPath } = scope;
  pruneUnusedImports(run.program);
  const { body } = run.program.node;
  const own = body.filter(
    each => !t.isExportNamedDeclaration(each) || !each.source,
  );
  // Skip names already bound as values (e.g. `export const X = _X` from `reExportSfc`)
  const valueNames = new Set(
    own
      .filter(each => !isTypeDeclaration(each))
      .flatMap(each => declaredName(each).split(','))
      .filter(name => name !== ''),
  );
  const read = sfcs.filter(
    ({ name }) =>
      !valueNames.has(name) &&
      own.some(each => someNode(each, node => t.isIdentifier(node, { name }))),
  );
  prependImports(run.program, [
    ...read.map(
      ({ name }) =>
        `import ${name} from './${sfcFileName(name, outPath, scope.state.sfcExtension)}';`,
    ),
    ...runtimeImportLines(run.runtime, outPath, scope.state.target),
    ...frameworkImportLines(run.moduleApis, VUE_TYPE_APIS, VUE_RUNTIME),
    ...run.importLines(),
  ]);
}

function isComponentSource(
  source: StringLiteral | null | undefined,
  sfcExtension: string,
): boolean {
  const from = source?.value ?? '';
  return from.endsWith(sfcExtension) && !from.endsWith(RUNE_MODULE);
}

function addExportedNames(
  statement: ExportNamedDeclaration,
  into: IFileExports,
  sfcExtension: string,
): void {
  const { declaration, source } = statement;
  const isTypeStatement = statement.exportKind === TYPE_ONLY;
  if (declaration) {
    const isType =
      t.isTSTypeAliasDeclaration(declaration) ||
      t.isTSInterfaceDeclaration(declaration);
    const names = declaredName(statement)
      .split(',')
      .filter(name => name !== '');
    (isType || isTypeStatement ? into.types : into.values).push(...names);
    return;
  }
  const isComponentFile = isComponentSource(source, sfcExtension);
  for (const specifier of statement.specifiers) {
    if (!t.isExportSpecifier(specifier) || !t.isIdentifier(specifier.exported))
      continue;
    const name = specifier.exported.name;
    if (isComponentFile) into.components.push(name);
    else if (isTypeStatement || specifier.exportKind === TYPE_ONLY)
      into.types.push(name);
    else into.values.push(name);
  }
}

function fileExports(scope: IFileScope): IFileExports {
  const exported: IFileExports = { values: [], types: [], components: [] };
  if (scope.run.defaultStatics)
    exported.defaultStatics = scope.run.defaultStatics;
  const { program } = scope.run;
  for (const statement of program.node.body) {
    if (
      t.isExportDefaultDeclaration(statement) &&
      statement.declaration.extra?.forwardsHost === true
    )
      exported.forwardsDefaultHost = true;
    if (t.isExportNamedDeclaration(statement))
      addExportedNames(statement, exported, scope.state.sfcExtension);
  }
  exported.values = exported.values.filter(name => !scope.internals.has(name));
  exported.types = exported.types.filter(name => !scope.internals.has(name));
  if (scope.state.sfcExtension === '.svelte') {
    exported.componentValues = exported.values.filter(name =>
      scope.localComponents.has(name),
    );
  }
  return exported;
}

function emptyRun(
  file: string,
  program: NodePath<Program>,
  { target, readFile }: IPackageState,
): IFileRun {
  hoistReactForms(program, { file, readFile });
  const react = reactBindings(program);
  return {
    file,
    program,
    hookInputTypes: hookInputTypes(program),
    react,
    contexts: new Set(),
    components: [],
    entries: [],
    runtime: new Set(),
    ...targetRun(target, { program, react }),
  };
}

// A component the file exported is still exported by it, from the SFC it became
function reExportSfc(
  scope: IFileScope,
  sfc: { name: string; exportedAs: string },
): void {
  const { program } = scope.run;
  const file = sfcFileName(sfc.name, scope.outPath, scope.state.sfcExtension);
  const source = t.stringLiteral(`./${file}`);
  if (
    scope.state.sfcExtension === '.svelte' &&
    typeDeclarationOf(program, sfc.exportedAs)
  ) {
    const local = program.scope.generateUidIdentifier(sfc.name);
    const declaration = t.variableDeclarator(
      t.identifier(sfc.exportedAs),
      t.cloneNode(local),
    );
    program.unshiftContainer(
      'body',
      t.importDeclaration([t.importDefaultSpecifier(local)], source),
    );
    program.pushContainer(
      'body',
      t.exportNamedDeclaration(t.variableDeclaration('const', [declaration])),
    );
    return;
  }
  const specifier = t.exportSpecifier(
    t.identifier('default'),
    t.identifier(sfc.exportedAs),
  );
  program.pushContainer(
    'body',
    t.exportNamedDeclaration(null, [specifier], source),
  );
}

// A later `export default Box;` or `export { Box as Other }` names a component that is now an
// SFC, so it goes, handed back as the re-export to write instead
function takeLaterExports(run: IFileRun, ported: ReadonlySet<string>) {
  const taken: { name: string; exportedAs: string }[] = [];
  for (const statement of run.program.get('body')) {
    if (statement.isExportDefaultDeclaration()) {
      const { declaration } = statement.node;
      if (!t.isIdentifier(declaration) || !ported.has(declaration.name))
        continue;
      taken.push({ name: declaration.name, exportedAs: 'default' });
      statement.remove();
    } else if (
      statement.isExportNamedDeclaration() &&
      statement.node.specifiers.length > 0
    ) {
      if (statement.node.source) continue;
      statement.node.specifiers = statement.node.specifiers.filter(each => {
        if (!t.isExportSpecifier(each) || !t.isIdentifier(each.exported))
          return true;
        if (!ported.has(each.local.name)) return true;
        taken.push({ name: each.local.name, exportedAs: each.exported.name });
        return false;
      });
      if (statement.node.specifiers.length === 0) statement.remove();
    }
  }
  return taken;
}

// Для AOT локальные классы из `imports` должны быть доступны из модуля
function exposeLocalClasses({ run, internals }: IFileScope): void {
  for (const site of run.components) {
    if (site.isDefault || site.isExported) continue;
    if (run.program.scope.getBinding(site.name)?.path.isClassDeclaration())
      internals.add(site.name);
  }
}

// An SFC target gives each component its own file, a JSX target a constant where it stood
function placeComponents(scope: IFileScope): {
  sfcs: ISfcOutput[];
  isTsx: boolean;
} {
  const { run, state } = scope;
  const { print } = run;
  if (print !== null) {
    const source = { file: run.file, program: run.program, state };
    const tagOfFor: ITagOfFor = nativeLocals =>
      inlineAwareTagResolver(source, nativeLocals, new Set());
    const isTsx = portTsxSites(run, {
      tagOfFor,
      state,
      outPath: scope.outPath,
      print,
    });
    exposeLocalClasses(scope);
    return { sfcs: [], isTsx };
  }
  const sfcs = portSites(scope);
  const exportedSfcs = new Set(sfcs.map(sfc => sfc.name));
  for (const site of run.components) {
    if (!site.statement.removed) site.statement.remove();
    if (site.isExported && exportedSfcs.has(site.name))
      reExportSfc(scope, { name: site.name, exportedAs: site.name });
    if (site.isDefault && exportedSfcs.has(site.name))
      reExportSfc(scope, { name: site.name, exportedAs: 'default' });
  }
  for (const later of takeLaterExports(run, exportedSfcs))
    reExportSfc(scope, later);
  return { sfcs, isTsx: false };
}

const hasCode = (program: Program): boolean =>
  program.body.some(statement => !t.isImportDeclaration(statement));

function portDeclarations(file: string, state: IPackageState, run: IFileRun) {
  lowerDefaultContexts(run, state.readFile);
  lowerContextUses(run, state.readFile);
  alignStaticImports(run.program, file, state.readFile);
  for (const statement of run.program.get('body')) {
    const isReExport =
      statement.isExportNamedDeclaration() && statement.node.source;
    if (
      statement.isImportDeclaration() ||
      statement.isExportAllDeclaration() ||
      isReExport
    )
      continue;
    guarded(run, statement, () => {
      const tagOf = inlineAwareTagResolver(
        { file, program: run.program, state },
        new Set(),
        new Set(),
      );
      const kept = {
        ...run,
        target: state.target,
        tagOf,
        readFile: state.readFile,
      };
      retypeInstances(statement, kept);
      const keepsJsx = lowerJsxHelper(statement, kept);
      const place = lowerKeptClass(statement, kept);
      const notes = portStatement(statement, run, keepsJsx, {
        file,
        tagOf,
        readFile: state.readFile,
      });
      place?.();
      return notes;
    });
  }
}

export function portFile(
  file: string,
  state: IPackageState,
  ast = parseFile(file),
): IPortedFile {
  ast.program.directives = [];
  const run = emptyRun(file, programOf(ast), state);
  lowerAnimatedNativeTags(run.program, file, state);
  retargetPressHandlers(run.program, state.intrinsicTags);
  portDeclarations(file, state, run);
  lowerLazyDrawer(run, state.target);
  // A `.vue` or `.svelte` script is a module of its own, and is retyped where it is printed
  acceptIgnoredProps(run, state.target);
  if (run.print !== null)
    for (const site of run.components) retypeComponent(run, site);
  if (run.hasRunes?.()) state.runeModules.add(file);
  const outPath = state.outPathOf(file);
  const localComponents = new Set(run.components.map(site => site.name));
  const scope: IFileScope = {
    run,
    state,
    outPath,
    localComponents,
    internals: new Set(),
    sfcRuntime: new Set(),
  };
  const module = { file, program: run.program, state, outPath };
  twinNativeTypes(module, scope.localComponents);
  const { sfcs, isTsx } = placeComponents(scope);
  lowerInlineNativeDeclarations(run.program);
  run.portFactoryCalls?.(run.program, file, state.readFile);
  exportInternals(run.program, scope.internals);
  rewriteImports(module);
  // After the imports move, so a hook borrowed from the library is renamed as an own one is
  run.renameHooks?.(run.program);
  addFlowRuntime(file, ast.program, run.runtime);
  addModuleImports(scope, sfcs);
  // A framework import stays only where the module itself reads the name
  pruneUnusedImports(run.program);
  // A render helper may keep its JSX in a module that draws no component
  const holdsJsx = isTsx || someNode(ast.program, node => t.isJSXElement(node));
  const modulePath = holdsJsx
    ? outPath.replace(/\.[jt]s$/, TSX_EXTENSION)
    : outPath;
  const print = modulePath.endsWith('.js') ? printJavaScript : printModule;
  const moduleCode = hasCode(ast.program) ? `${print(ast)}\n` : null;
  const exports = fileExports(scope);
  const runtime = new Set([...run.runtime, ...scope.sfcRuntime]);
  return {
    outPath: modulePath,
    moduleCode,
    sfcs,
    exports,
    entries: run.entries,
    runtime,
  };
}
