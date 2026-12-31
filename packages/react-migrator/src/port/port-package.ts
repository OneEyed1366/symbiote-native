// Ports a React Native package to one framework: walks it from its entry, writes port and ledger
// Usage: node src/port/port-package.ts <package-src-dir> <out-dir> [target]
import { basename, extname, join, relative } from 'node:path';
import ts from 'typescript';
import { parseArgs } from 'node:util';
import type { File, Statement } from '@babel/types';
import {
  PLATFORM_PART,
  PLATFORM_SUFFIX,
  babelTypes as t,
  createFileReader,
  plainTwinOf,
  platformFilesOf,
} from '../source-graph.ts';
import { reachableFiles, someNode } from '../source-graph.ts';
import {
  borrowedFiles,
  expoGoOutput,
  libraryOutPath,
  readLibrary,
} from './library-hooks.ts';
import { findEntry, resolveModule } from '../source-graph.ts';
import type { IReadFile } from '../source-graph.ts';
import { PORT_TARGET } from './targets.ts';
import type { IPortTarget } from './targets.ts';
import type { IPortEntry } from './ledger.ts';
import { sfcDialect } from './printers.ts';
import {
  adapterExports,
  androidImportReader,
  intrinsicTags,
  ownTypeImports,
  siblingExports,
} from './port-import-surfaces.ts';
import { readPackageFacts } from './package-facts.ts';
import { isPlainJavaScript, markUntypedCode } from './plain-javascript.ts';
import {
  mergeSiblingDeclarations,
  siblingDtsDependencies,
} from './dts-siblings.ts';
import {
  portReactFile,
  prepareClassRefs,
  preparePressHandlers,
} from './react/port-file.ts';
import {
  clearOutDir,
  plainFile,
  publicDeclarations,
  typedScript,
  writePort,
} from './write-port.ts';
import { bridgeHostInstanceProgram } from './svelte/host-instance.ts';
import { portFile } from './vue-sfc/port-file.ts';
import type { IPortedFile } from './vue-sfc/port-file.ts';
import { portAllFiles } from './port-rune-pass.ts';
import { RUNE_EXTENSION } from './vue-sfc/sfc-imports.ts';
import type { IPackageState } from './vue-sfc/sfc-imports.ts';
import { TARGET_SETUP } from './target-setups.ts';

const SOURCE_EXTENSION = /\.[jt]sx?$/;

// `entryOut`: where the entry of the source landed, relative to `outDir`.
// `adapterModule`: what the port imports in place of `react-native`
export type IPortReport = {
  outDir: string;
  files: string[];
  entries: IPortEntry[];
  entryOut: string;
  adapterModule: string;
};

export { writeOut } from './write-port.ts';
export { PORT_TARGET } from './targets.ts';
export type { IPortTarget } from './targets.ts';
const PORT_TARGETS: ReadonlySet<string> = new Set(Object.values(PORT_TARGET));
const isPortTarget = (value: string): value is IPortTarget =>
  PORT_TARGETS.has(value);

// После переноса Flow даже модули без JSX могут содержать синтаксис TypeScript
export function outPathRule(
  root: string,
  target: IPortTarget,
  readFile: IReadFile = createFileReader(),
): IPackageState['outPathOf'] {
  return file => {
    const path = relative(root, file);
    const keepsSuffix =
      plainTwinOf(file) !== null || platformFilesOf(file).length > 0;
    const out = keepsSuffix ? path : path.replace(PLATFORM_SUFFIX, '');
    if (target !== PORT_TARGET.react)
      return isPlainJavaScript(file, readFile)
        ? out
        : out.replace(SOURCE_EXTENSION, '.ts');
    if (!/\.jsx?$/.test(out)) return out;
    // `moduleSuffixes` проверяет обычный `.ts` раньше платформенного `.tsx`
    const variants = plainTwinOf(file)
      ? [file]
      : [file, ...platformFilesOf(file)];
    const hasJsx = variants.some(source =>
      someNode(
        readFile(source),
        node => t.isJSXElement(node) || t.isJSXFragment(node),
      ),
    );
    if (!hasJsx && isPlainJavaScript(file, readFile)) return out;
    return out.replace(SOURCE_EXTENSION, hasJsx ? '.tsx' : '.ts');
  };
}

// A package with more than one surface starts from the file named, relative to `root`
export function entryOf(root: string, entryFile: string | undefined): string {
  const entry =
    entryFile === undefined
      ? findEntry(root)
      : (resolveModule(
          join(root, 'index'),
          `./${entryFile.replace(SOURCE_EXTENSION, '')}`,
        ) ?? undefined);
  if (entry === undefined) throw new Error(`no index file under ${root}`);
  return entry;
}

const withoutExtension = (path: string): string =>
  path.replace(SOURCE_EXTENSION, '');

const exportsDefault = (statement: Statement): boolean =>
  t.isExportDefaultDeclaration(statement) ||
  (t.isExportNamedDeclaration(statement) &&
    statement.specifiers.some(each =>
      t.isIdentifier(each.exported, { name: 'default' }),
    ));

// A pair with no plain file gets one, for tsc to resolve: Metro takes a platform file first
function pairBase(file: string, state: IPackageState): IPortedFile[] {
  const name = withoutExtension(basename(file).replace(PLATFORM_PART, ''));
  // The plain name leads to a platform file only where there is no plain one
  const isLonely =
    PLATFORM_PART.test(file) && resolveModule(file, `./${name}`) === file;
  if (!isLonely || platformFilesOf(file).length === 0) return [];
  const out = state.outPathOf(file);
  const from = `'./${withoutExtension(basename(out))}'`;
  const lines = [`export * from ${from};`];
  if (state.readFile(file).program.body.some(exportsDefault))
    lines.push(`export { default } from ${from};`);
  // A plain-JS file stays JS, as tsc reads no declarations of a `.js` through a `.ts`
  const extension = extname(out) === '.js' ? '.js' : '.ts';
  const base = `${withoutExtension(out.replace(PLATFORM_PART, ''))}${extension}`;
  return [plainFile(base, `${lines.join('\n')}\n`)];
}

// What a port knows about the package while it walks it, kept apart so `portPackage` reads as steps
type IPackageSetup = Pick<IPackageState, 'library' | 'siblings'>;

function stateOf(
  root: string,
  target: IPortTarget,
  readFile: IReadFile,
  { library, siblings }: IPackageSetup,
): IPackageState {
  const { adapterModule, typeTwins, hookTwins } = TARGET_SETUP[target];
  const adapter = adapterExports(adapterModule, readFile);
  const sourcePathOf = outPathRule(root, target, readFile);
  const plainPathOf = (file: string): string =>
    (library && libraryOutPath(library, file)) ?? sourcePathOf(file);
  const runeModules = new Set<string>();
  return {
    target,
    sfcExtension: sfcDialect(target).extension,
    root,
    readFile,
    exportsOf: new Map(),
    // Dependencies are ported first, so an importer already knows which of them hold a rune
    outPathOf: file =>
      runeModules.has(file)
        ? plainPathOf(file).replace(/\.ts$/, RUNE_EXTENSION)
        : plainPathOf(file),
    runeModules,
    adapterModule,
    adapterExports: adapter.values,
    adapterTypes: adapter.types,
    typeTwins: typeTwins ?? {},
    hookTwins: hookTwins ?? {},
    intrinsicTags: intrinsicTags(),
    library,
    siblings,
    siblingExports: siblingExports(siblings, readFile),
  };
}

export type IPortOptions = {
  // The file the port starts from, when it is not the package's own entry
  entryFile?: string;
  // Upstream package -> the package of ours that is already ported by hand, imported in its place
  siblings?: Readonly<Record<string, string>>;
  // Skip TypeScript checking on files generated from untyped JS or Flow upstream sources
  nocheckUntyped?: boolean;
};

// Apply self imports to prepared class trees too, without reparsing them
function packageReaders(entry: string, own: string[], state: IPackageState) {
  const { root, readFile, target } = state;
  const parsed = readPackageFacts([...own], readFile);
  const refs =
    target === PORT_TARGET.react ? prepareClassRefs([...own], state) : null;
  const reader =
    target === PORT_TARGET.svelte
      ? androidImportReader(entry, readFile, parsed, state.outPathOf)
      : parsed;
  const pressAsts =
    target === PORT_TARGET.svelte ||
    target === PORT_TARGET.solid ||
    target === PORT_TARGET.vueSfc
      ? new Map()
      : null;
  if (pressAsts) preparePressHandlers(own, state, pressAsts, reader);
  const parseForPort = ownTypeImports(
    root,
    entry,
    file => refs?.get(file) ?? pressAsts?.get(file) ?? reader(file),
  );
  return { parseForPort, refs };
}

const isHostInstanceFile = (file: string): boolean =>
  /(^|\/)hostInstance\.tsx?$/.test(file);

// A sibling `.d.ts` can import a module (such as `types`) that runtime `.js` never imports
function reachableWithDts(entry: string, readFile: IReadFile): string[] {
  const entryOwn = reachableFiles(entry, readFile);
  const dtsDeps = entryOwn.flatMap(file => siblingDtsDependencies(file));
  const dtsOwn = dtsDeps.flatMap(seed => reachableFiles(seed, readFile));
  return [...new Set([...dtsOwn, ...entryOwn])];
}

function packageFileReader() {
  const base = createFileReader();
  const merged = new Map<string, File>();
  const readFile: IReadFile = file => merged.get(file) ?? base(file);
  const recordMerged = (file: string, ast: File): void => {
    merged.set(file, t.cloneNode(ast, true));
  };
  return { base, readFile, recordMerged };
}

// Keep each re-export's rewrite apart so the barrel pass stays readable
function typedBarrelExport(
  statement: ts.Statement,
  source: ts.SourceFile,
  classes: Set<string>,
  context: { specifier: string; starSources: ReadonlySet<string> },
) {
  const { specifier, starSources } = context;
  if (!ts.isExportDeclaration(statement) || statement.isTypeOnly) return null;
  if (!statement.exportClause || !ts.isNamedExports(statement.exportClause))
    return null;
  if (
    !statement.moduleSpecifier ||
    !ts.isStringLiteral(statement.moduleSpecifier)
  )
    return null;
  const matching = statement.exportClause.elements.filter(
    element => !element.isTypeOnly && classes.has(element.name.text),
  );
  if (!matching.length) return null;
  const rest = statement.exportClause.elements.filter(
    element => !matching.includes(element),
  );
  const from = statement.moduleSpecifier.text;
  if (!starSources.has(withoutExtension(from))) return null;
  const lines = rest.length
    ? [
        `export { ${rest.map(element => element.getText(source)).join(', ')} } from '${from}';`,
      ]
    : [];
  for (const element of matching) {
    const name = element.name.text;
    const original = element.propertyName?.text ?? name;
    const local = `_${name}_barrel`;
    lines.push(`import { ${original} as ${local} } from '${from}';`);
    lines.push(
      `export const ${name}: typeof import('${specifier}').${name} = ${local};`,
    );
    lines.push(`export type ${name} = import('${specifier}').${name};`);
  }
  return {
    start: statement.getStart(source),
    end: statement.end,
    text: lines.join('\n'),
  };
}

// A barrel's declaration can describe a class more precisely than its JavaScript implementation
function typeBarrelClasses(
  port: IPortedFile,
  declarations: IPortedFile[],
  starSources: ReadonlySet<string>,
): void {
  const code = port.moduleCode;
  const declaration = declarations.find(item =>
    item.outPath.endsWith('.public-types.d.ts'),
  );
  if (!code || !declaration?.moduleCode) return;
  const types = ts.createSourceFile(
    declaration.outPath,
    declaration.moduleCode,
    ts.ScriptTarget.Latest,
    true,
  );
  const classes = new Set(
    types.statements.flatMap(statement =>
      ts.isClassDeclaration(statement) && statement.name
        ? [statement.name.text]
        : [],
    ),
  );
  if (!classes.size) return;
  const source = ts.createSourceFile(
    port.outPath,
    code,
    ts.ScriptTarget.Latest,
    true,
  );
  const specifier = `./${basename(declaration.outPath, '.d.ts')}`;
  const replacements = source.statements.flatMap(statement => {
    const replacement = typedBarrelExport(statement, source, classes, {
      specifier,
      starSources,
    });
    return replacement ? [replacement] : [];
  });
  for (const replacement of replacements.reverse()) {
    port.moduleCode =
      port.moduleCode?.slice(0, replacement.start) +
      replacement.text +
      port.moduleCode?.slice(replacement.end);
  }
}

type IOneSourceInput = {
  file: string;
  entry: string;
  state: IPackageState;
  parseForPort: IReadFile;
  hasRefs: boolean;
  recordMerged: (file: string, ast: File) => void;
  readFile: IReadFile;
  nocheckUntyped: boolean;
};

// Kept apart from the package walk: one source file ports (or carries) on its own
function portOneSource(input: IOneSourceInput): {
  files: IPortedFile[];
  entryOut: string | null;
} {
  const {
    file,
    entry,
    state,
    parseForPort,
    hasRefs,
    recordMerged,
    readFile,
    nocheckUntyped,
  } = input;
  const carried = typedScript(file, state.outPathOf(file));
  if (carried !== null) {
    const entryOut = file === entry ? (carried[0]?.[0] ?? null) : null;
    return {
      files: carried.map(([path, code]) => plainFile(path, code)),
      entryOut,
    };
  }
  const ast = parseForPort(file);
  const starSources = new Set(
    ast.program.body.flatMap(statement =>
      t.isExportAllDeclaration(statement)
        ? [withoutExtension(statement.source.value)]
        : [],
    ),
  );
  if (mergeSiblingDeclarations(file, ast, state.root)) recordMerged(file, ast);
  if (
    !hasRefs &&
    state.target === PORT_TARGET.svelte &&
    isHostInstanceFile(file)
  ) {
    bridgeHostInstanceProgram(ast.program);
  }
  const result = hasRefs
    ? portReactFile(file, state, ast)
    : portFile(file, state, ast);
  if (!hasRefs) state.exportsOf.set(file, result.exports);
  if (nocheckUntyped) {
    result.moduleCode = markUntypedCode(file, result.moduleCode, readFile);
  }
  const declarations = publicDeclarations(file, result);
  typeBarrelClasses(result, declarations, starSources);
  return {
    files: [result, ...declarations],
    entryOut: file === entry ? result.outPath : null,
  };
}

export function portPackage(
  root: string,
  outDir: string,
  target: IPortTarget,
  { entryFile, siblings = {}, nocheckUntyped = false }: IPortOptions = {},
): IPortReport {
  const filesReader = packageFileReader();
  const { readFile, recordMerged } = filesReader;
  const library = readLibrary(root, filesReader.base);
  const state = stateOf(root, target, readFile, { library, siblings });
  const entry = entryOf(root, entryFile);
  const own = reachableWithDts(entry, filesReader.base);
  const { parseForPort, refs } = packageReaders(entry, own, state);
  // First, as the package's own files import them
  const borrowed =
    library === null ? [] : borrowedFiles(own, readFile, library);
  const { ported, entryOut } = portAllFiles({
    allFiles: [...borrowed, ...own],
    entryOut: state.outPathOf(entry),
    state,
    readFile,
    portOne: file =>
      portOneSource({
        file,
        entry,
        state,
        parseForPort,
        hasRefs: refs !== null,
        recordMerged,
        readFile,
        nocheckUntyped,
      }),
  });
  clearOutDir(outDir);
  // What the port writes that no source of the package has
  const support = own.flatMap(file => pairBase(file, state));
  const expoGo = library === null ? null : expoGoOutput(own, readFile, library);
  if (expoGo !== null) support.push(plainFile(expoGo.outPath, expoGo.code));
  const { adapterModule } = state;
  const files = writePort(
    outDir,
    [...ported, ...support],
    state,
    TARGET_SETUP[target],
  );
  const entries = ported.flatMap(file => file.entries);
  return {
    outDir,
    files,
    entries,
    entryOut,
    adapterModule,
  };
}

if (import.meta.main) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { 'nocheck-untyped': { type: 'boolean' } },
  });
  const [root, outDir, target = PORT_TARGET.vueSfc] = positionals;
  if (!root || !outDir || !isPortTarget(target)) {
    const targets = [...PORT_TARGETS].join('|');
    throw new Error(
      `Usage: node src/port/port-package.ts <package-src-dir> <out-dir> [${targets}] [--nocheck-untyped]`,
    );
  }
  const report = portPackage(root, outDir, target, {
    nocheckUntyped: values['nocheck-untyped'],
  });
  const refused = report.entries.filter(entry => entry.status === 'refused');
  const lines = refused.map(
    entry => `refused ${entry.name}: ${entry.reason ?? ''}`,
  );
  const total = `${report.entries.length - refused.length} ported, ${refused.length} refused`;
  const summary = `${total}, ${report.files.length} files`;
  process.stdout.write(`${[...lines, summary].join('\n')}\n`);
}
