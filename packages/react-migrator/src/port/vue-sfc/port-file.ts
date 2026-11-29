// One source file of the package as a `.ts` module plus one `.vue` per component it declares
import { basename } from 'node:path';
import { parse } from '@babel/parser';
import type { NodePath } from '@babel/traverse';
import type { ExportNamedDeclaration, Program } from '@babel/types';
import { babelTypes as t, parseFile } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { PORT_STATUS, PortRefusal, refuse } from '../ledger.ts';
import type { IPortEntry } from '../ledger.ts';
import { dirnameOf, frameworkImportLines, pruneUnusedImports, rewriteImports } from '../module-imports.ts';
import { sfcDialect, targetRun } from '../printers.ts';
import { tagResolver } from '../tags.ts';
import { portTsxSites } from '../vue-tsx/sites.ts';
import type { ITagOfFor } from '../vue-tsx/sites.ts';
import { portComponent } from './component.ts';
import { VUE_TYPE_APIS } from './hooks.ts';
import type { IPortRuntime, IVueApi } from './hooks.ts';
import { TYPE_ONLY, relativeSpecifier, sfcImportLines } from './sfc-imports.ts';
import type { IFileExports, IPackageState } from './sfc-imports.ts';
import {
  declaredName,
  guarded,
  portStatement,
  programOf,
  reactBindings,
} from './statements.ts';
import type { IComponentSite, IFileRun } from './statements.ts';

// The module each copied helper lands in at the port's root; its extension is the target's own
export const RUNTIME_FILE: Readonly<Record<IPortRuntime, string>> = {
  createContextBridge: 'context-bridge',
  runEffect: 'effect',
  NativeView: 'native-view',
  mergeProps: 'merge-props',
  createState: 'create-state',
  PortedElement: 'ported-element',
};
const VUE_RUNTIME = '@vue/runtime-core';
const TS_EXTENSION = '.ts';
const TSX_EXTENSION = '.tsx';

export type ISfcOutput = { name: string; outPath: string; code: string };
export type IPortedFile = {
  outPath: string;
  moduleCode: string | null;
  sfcs: ISfcOutput[];
  exports: IFileExports;
  entries: IPortEntry[];
  runtime: Set<IPortRuntime>;
};

type IFileScope = {
  run: IFileRun;
  state: IPackageState;
  outPath: string;
  localComponents: ReadonlySet<string>;
  internals: Set<string>;
  sfcRuntime: Set<IPortRuntime>;
};

function runtimeImportLines(runtime: ReadonlySet<IPortRuntime>, fromOut: string): string[] {
  return [...runtime].sort().map((name) => {
    return `import { ${name} } from '${relativeSpecifier(fromOut, RUNTIME_FILE[name])}';`;
  });
}

function sfcFor(site: IComponentSite, scope: IFileScope): ISfcOutput {
  const { run, state } = scope;
  const nativeLocals = new Set<string>();
  const tagNames = new Set<string>();
  const vueApis = new Set<IVueApi>();
  const dialect = sfcDialect(state.target);
  const rules = { react: run.react, vueApis, runtime: new Set<IPortRuntime>(), reactivity: dialect.reactivity(vueApis) };
  const tagOf = tagResolver({ file: run.file, program: run.program, state }, nativeLocals, tagNames);
  const port = portComponent({ fn: site.fn, program: run.program, rules, tagOf }, dialect);
  const names = new Set([...port.programNames, ...tagNames]);
  names.delete(site.name);
  const reactLeft = [...names].find((name) => run.react.has(name));
  if (reactLeft !== undefined) refuse(`React API ${reactLeft} has no rule in a component`);
  const moduleSpecifier = `./${basename(scope.outPath, TS_EXTENSION)}`;
  const others = new Set([...scope.localComponents].filter((name) => name !== site.name));
  const sfcScope = { file: run.file, program: run.program, state, nativeLocals, moduleSpecifier };
  const imports = sfcImportLines(names, { ...sfcScope, localComponents: others });
  for (const name of imports.fromModule) scope.internals.add(name);
  const outPath = `${dirnameOf(scope.outPath)}${site.name}${dialect.extension}`;
  for (const name of rules.runtime) scope.sfcRuntime.add(name);
  const lines = [
    ...dialect.importLines(rules.vueApis),
    ...runtimeImportLines(rules.runtime, outPath),
    ...imports.lines,
  ];
  const script = `${dialect.scriptTag}\n${lines.join('\n')}\n\n${port.setup}</script>\n`;
  run.entries.push({ file: run.file, name: site.name, status: PORT_STATUS.ported, notes: port.notes });
  return { name: site.name, outPath, code: `${script}\n${port.template}` };
}

function portSites(scope: IFileScope): ISfcOutput[] {
  return scope.run.components.flatMap((site) => {
    try {
      return [sfcFor(site, scope)];
    } catch (error) {
      if (!(error instanceof PortRefusal)) throw error;
      const entry = { file: scope.run.file, name: site.name, status: PORT_STATUS.refused };
      scope.run.entries.push({ ...entry, reason: error.message, notes: [] });
      return [];
    }
  });
}

// A name a component imports from the module is exported for it, and kept out of the package API
function exportInternals(program: NodePath<Program>, internals: Set<string>): void {
  for (const name of internals) {
    const declaration = program.scope.getBinding(name)?.path;
    const statement = declaration?.isVariableDeclarator() ? declaration.parentPath : declaration;
    if (!statement?.isDeclaration() || statement.parentPath?.isExportNamedDeclaration()) {
      internals.delete(name);
      continue;
    }
    statement.replaceWith(t.exportNamedDeclaration(statement.node));
  }
}

function addModuleImports(scope: IFileScope): void {
  const { run, outPath } = scope;
  const lines = [
    ...runtimeImportLines(run.runtime, outPath),
    ...frameworkImportLines(run.moduleApis, VUE_TYPE_APIS, VUE_RUNTIME),
    ...run.importLines(),
  ];
  if (lines.length === 0) return;
  const parsed = parse(lines.join('\n'), { sourceType: 'module', plugins: ['typescript'] });
  run.program.unshiftContainer('body', parsed.program.body);
}

function addExportedNames(statement: ExportNamedDeclaration, into: IFileExports, sfcExtension: string): void {
  const { declaration, source } = statement;
  const isTypeStatement = statement.exportKind === TYPE_ONLY;
  if (declaration) {
    const isType = t.isTSTypeAliasDeclaration(declaration) || t.isTSInterfaceDeclaration(declaration);
    const names = declaredName(statement).split(',').filter((name) => name !== '');
    (isType || isTypeStatement ? into.types : into.values).push(...names);
    return;
  }
  const isComponentFile = source?.value.endsWith(sfcExtension) === true;
  for (const specifier of statement.specifiers) {
    if (!t.isExportSpecifier(specifier) || !t.isIdentifier(specifier.exported)) continue;
    const name = specifier.exported.name;
    if (isComponentFile) into.components.push(name);
    else if (isTypeStatement || specifier.exportKind === TYPE_ONLY) into.types.push(name);
    else into.values.push(name);
  }
}

function fileExports(scope: IFileScope): IFileExports {
  const exported: IFileExports = { values: [], types: [], components: [] };
  const { program } = scope.run;
  for (const statement of program.node.body) {
    if (t.isExportNamedDeclaration(statement)) addExportedNames(statement, exported, scope.state.sfcExtension);
  }
  exported.values = exported.values.filter((name) => !scope.internals.has(name));
  return exported;
}

function emptyRun(file: string, program: NodePath<Program>, target: IPackageState['target']): IFileRun {
  return {
    file,
    program,
    react: reactBindings(program),
    contexts: new Set(),
    components: [],
    entries: [],
    runtime: new Set(),
    ...targetRun(target),
  };
}

// A component the file exported is still exported by it, from the SFC it became
function reExportSfc(program: NodePath<Program>, name: string, sfcExtension: string): void {
  const specifier = t.exportSpecifier(t.identifier('default'), t.identifier(name));
  const statement = t.exportNamedDeclaration(null, [specifier], t.stringLiteral(`./${name}${sfcExtension}`));
  program.pushContainer('body', statement);
}

// An SFC target gives each component its own file, a JSX target a constant where it stood
function placeComponents(scope: IFileScope): { sfcs: ISfcOutput[]; isTsx: boolean } {
  const { run, state } = scope;
  const { print } = run;
  if (print !== null) {
    const source = { file: run.file, program: run.program, state };
    const tagOfFor: ITagOfFor = (nativeLocals) => tagResolver(source, nativeLocals, new Set());
    return { sfcs: [], isTsx: portTsxSites(run, { tagOfFor, state, outPath: scope.outPath, print }) };
  }
  const sfcs = portSites(scope);
  const exportedSfcs = new Set(sfcs.map((sfc) => sfc.name));
  for (const site of run.components) {
    if (!site.statement.removed) site.statement.remove();
    if (site.isExported && exportedSfcs.has(site.name)) reExportSfc(run.program, site.name, state.sfcExtension);
  }
  return { sfcs, isTsx: false };
}

const hasCode = (program: Program): boolean =>
  program.body.some((statement) => !t.isImportDeclaration(statement));

export function portFile(file: string, state: IPackageState): IPortedFile {
  const ast = parseFile(file);
  ast.program.directives = [];
  const run = emptyRun(file, programOf(ast), state.target);
  for (const statement of run.program.get('body')) {
    const isReExport = statement.isExportNamedDeclaration() && statement.node.source;
    if (statement.isImportDeclaration() || statement.isExportAllDeclaration() || isReExport) continue;
    guarded(run, statement, () => portStatement(statement, run));
  }
  const outPath = state.outPathOf(file);
  const localComponents = new Set(run.components.map((site) => site.name));
  const scope: IFileScope = {
    run,
    state,
    outPath,
    localComponents,
    internals: new Set(),
    sfcRuntime: new Set(),
  };
  const { sfcs, isTsx } = placeComponents(scope);
  run.renameHooks?.(run.program);
  exportInternals(run.program, scope.internals);
  rewriteImports({ file, program: run.program, state, outPath });
  pruneUnusedImports(run.program);
  addModuleImports(scope);
  const moduleCode = hasCode(ast.program) ? `${printCode(ast)}\n` : null;
  const exports = fileExports(scope);
  const runtime = new Set([...run.runtime, ...scope.sfcRuntime]);
  const modulePath = isTsx ? outPath.replace(/\.ts$/, TSX_EXTENSION) : outPath;
  return { outPath: modulePath, moduleCode, sfcs, exports, entries: run.entries, runtime };
}
