// Ports a React Native package to one framework: walks it from its entry, writes port and ledger
// Usage: node src/port/port-package.ts <package-src-dir> <out-dir> [target]
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { Statement } from '@babel/types';
import { babelTypes as t, createFileReader, findEntry, resolveModule } from '../source-graph.ts';
import type { IReadFile } from '../source-graph.ts';
import { PORT_STATUS } from './ledger.ts';
import { PORT_TARGET } from './targets.ts';
import type { IPortTarget } from './targets.ts';
import type { IPortEntry } from './ledger.ts';
import { sfcDialect } from './printers.ts';
import { portReactFile } from './react/port-file.ts';
import type { IPortRuntime } from './vue-sfc/hooks.ts';
import { RUNTIME_FILE, portFile } from './vue-sfc/port-file.ts';
import type { IPortedFile } from './vue-sfc/port-file.ts';
import { TYPE_ONLY } from './vue-sfc/sfc-imports.ts';
import type { IPackageState } from './vue-sfc/sfc-imports.ts';

const LEDGER_FILE = 'ledger.json';
// The host tag table is derived from `@symbiote-native/components` and is the same for every target
const TAG_TABLE_MODULE = '@symbiote-native/vue';
const INTRINSIC_TAGS_FILE = '../intrinsic-tags.cjs';
const PLATFORM_SUFFIX = /\.native(?=\.[jt]sx?$)/;
const SOURCE_EXTENSION = /\.[jt]sx?$/;
const RUNTIME_EXTENSIONS = ['.ts', '.tsx', '.svelte'] as const;

type ITargetSetup = {
  adapterModule: string;
  runtimeDir: string;
  // The files a copied helper imports, copied beside it
  companions?: Partial<Record<IPortRuntime, readonly string[]>>;
  typeTwins?: IPackageState['typeTwins'];
};
const vueTarget = { adapterModule: '@symbiote-native/vue', runtimeDir: './vue-sfc/' };
// The adapter a port imports and the folder its copied helpers come from
const TARGET_SETUP: Readonly<Record<IPortTarget, ITargetSetup>> = {
  [PORT_TARGET.vueSfc]: vueTarget,
  [PORT_TARGET.vueTsx]: vueTarget,
  [PORT_TARGET.solid]: { adapterModule: '@symbiote-native/solid', runtimeDir: './solid/runtime/' },
  [PORT_TARGET.svelte]: {
    adapterModule: '@symbiote-native/svelte',
    runtimeDir: './svelte/runtime/',
    companions: { createContextBridge: ['context-consumer', RUNTIME_FILE.mergeProps] },
  },
  [PORT_TARGET.angular]: {
    adapterModule: '@symbiote-native/angular',
    runtimeDir: './angular/runtime/',
    // A tag takes children from the template, so Angular names its view props after the element
    typeTwins: { ViewProps: 'IElementProps' },
  },
  // A React port copies no helper. `Ref<View>` types the ref to the host view
  [PORT_TARGET.react]: {
    adapterModule: '@symbiote-native/react',
    runtimeDir: './react/',
    typeTwins: { View: 'IHostInstance' },
  },
};

export type IPortReport = { outDir: string; files: string[]; entries: IPortEntry[] };

function sourceOf(statement: Statement): string | null {
  const hasSource =
    t.isImportDeclaration(statement) ||
    t.isExportAllDeclaration(statement) ||
    t.isExportNamedDeclaration(statement);
  return hasSource && statement.source ? statement.source.value : null;
}

const exportAllSource = (statement: Statement): string | null =>
  t.isExportAllDeclaration(statement) ? statement.source.value : null;

// Dependencies come first, so a file is ported after every file it re-exports from
function reachableFiles(entry: string, readFile: IReadFile, edgeOf = sourceOf): string[] {
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const statement of readFile(file).program.body) {
      const source = edgeOf(statement);
      const target = source === null ? null : resolveModule(file, source);
      if (target !== null) visit(target);
    }
    order.push(file);
  };
  visit(entry);
  return order;
}

// The names the adapter's barrel exports by name, through its `export *`: a `react-native` import
// retargets to them
function adapterExports(adapterModule: string, readFile: IReadFile): { values: Set<string>; types: Set<string> } {
  const values = new Set<string>();
  const types = new Set<string>();
  const barrels = reachableFiles(createRequire(import.meta.url).resolve(adapterModule), readFile, exportAllSource);
  for (const statement of barrels.flatMap((file) => readFile(file).program.body)) {
    if (!t.isExportNamedDeclaration(statement)) continue;
    for (const specifier of statement.specifiers) {
      if (!t.isExportSpecifier(specifier) || !t.isIdentifier(specifier.exported)) continue;
      const isType = statement.exportKind === TYPE_ONLY || specifier.exportKind === TYPE_ONLY;
      (isType ? types : values).add(specifier.exported.name);
    }
  }
  return { values, types };
}

// The host tags the adapter's compilers take as elements, from the table they read themselves
function intrinsicTags(): ReadonlySet<string> {
  const require_ = createRequire(import.meta.url);
  const tags: unknown = require_(join(dirname(require_.resolve(TAG_TABLE_MODULE)), INTRINSIC_TAGS_FILE));
  if (!(tags instanceof Set)) throw new Error(`${TAG_TABLE_MODULE} ${INTRINSIC_TAGS_FILE} is no Set`);
  return new Set([...tags].filter((tag) => typeof tag === 'string'));
}

// A previous port is replaced whole; a folder that holds anything else is left alone
function clearOutDir(outDir: string): void {
  if (!existsSync(outDir)) return;
  const isPreviousPort = existsSync(join(outDir, LEDGER_FILE));
  if (!isPreviousPort && readdirSync(outDir).length > 0) {
    throw new Error(`${outDir} is not empty and holds no ${LEDGER_FILE}: refusing to overwrite it`);
  }
  rmSync(outDir, { recursive: true, force: true });
}

function writeOut(outDir: string, path: string, code: string): void {
  const target = join(outDir, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, code);
}

// A copied helper keeps its own extension: Solid's needs JSX where Vue's is plain TypeScript
function runtimeSource(runtimeDir: string, name: string): { path: string; file: string } {
  const sourceDir = fileURLToPath(new URL(runtimeDir, import.meta.url));
  const extension = RUNTIME_EXTENSIONS.find((each) => existsSync(join(sourceDir, `${name}${each}`)));
  if (extension === undefined) throw new Error(`no copied helper ${name} in ${runtimeDir}`);
  return { path: join(sourceDir, `${name}${extension}`), file: `${name}${extension}` };
}

function helperFiles(ported: IPortedFile[], companions: ITargetSetup['companions']): Set<string> {
  const names = ported.flatMap((file) => [...file.runtime]);
  return new Set(names.flatMap((name) => [RUNTIME_FILE[name], ...(companions?.[name] ?? [])]));
}

function writePort(outDir: string, ported: IPortedFile[], root: string, setup: ITargetSetup): string[] {
  const written: string[] = [];
  for (const file of ported) {
    if (file.moduleCode !== null) {
      writeOut(outDir, file.outPath, file.moduleCode);
      written.push(file.outPath);
    }
    for (const sfc of file.sfcs) {
      writeOut(outDir, sfc.outPath, sfc.code);
      written.push(sfc.outPath);
    }
  }
  for (const helper of helperFiles(ported, setup.companions)) {
    const { path, file } = runtimeSource(setup.runtimeDir, helper);
    writeOut(outDir, file, readFileSync(path, 'utf8'));
    written.push(file);
  }
  const entries = ported.flatMap((file) =>
    file.entries.map((entry) => ({ ...entry, file: relative(root, entry.file) })),
  );
  writeOut(outDir, LEDGER_FILE, `${JSON.stringify({ files: written, entries }, null, 2)}\n`);
  return written;
}

export { PORT_TARGET } from './targets.ts';
export type { IPortTarget } from './targets.ts';
const PORT_TARGETS: ReadonlySet<string> = new Set(Object.values(PORT_TARGET));
const isPortTarget = (value: string): value is IPortTarget => PORT_TARGETS.has(value);

// A React port keeps upstream's JSX, so its files keep their extension too
function outPathRule(root: string, target: IPortTarget): IPackageState['outPathOf'] {
  const extensionOf = (path: string): string =>
    target === PORT_TARGET.react ? path : path.replace(SOURCE_EXTENSION, '.ts');
  return (file) => extensionOf(relative(root, file).replace(PLATFORM_SUFFIX, ''));
}

export function portPackage(root: string, outDir: string, target: IPortTarget): IPortReport {
  const entry = findEntry(root);
  if (entry === undefined) throw new Error(`no index file under ${root}`);
  const readFile = createFileReader();
  const setup = TARGET_SETUP[target];
  const { adapterModule } = setup;
  const adapter = adapterExports(adapterModule, readFile);
  const state: IPackageState = {
    target,
    sfcExtension: sfcDialect(target).extension,
    root,
    readFile,
    exportsOf: new Map(),
    outPathOf: outPathRule(root, target),
    adapterModule,
    adapterExports: adapter.values,
    adapterTypes: adapter.types,
    typeTwins: setup.typeTwins ?? {},
    intrinsicTags: intrinsicTags(),
  };
  const ported = reachableFiles(entry, readFile).map((file) => {
    if (target === PORT_TARGET.react) return portReactFile(file, state);
    const result = portFile(file, state);
    state.exportsOf.set(file, result.exports);
    return result;
  });
  clearOutDir(outDir);
  const files = writePort(outDir, ported, root, setup);
  return { outDir, files, entries: ported.flatMap((file) => file.entries) };
}

if (import.meta.main) {
  const { positionals } = parseArgs({ allowPositionals: true });
  const [root, outDir, target = PORT_TARGET.vueSfc] = positionals;
  if (!root || !outDir || !isPortTarget(target)) {
    const targets = [...PORT_TARGETS].join('|');
    throw new Error(`Usage: node src/port/port-package.ts <package-src-dir> <out-dir> [${targets}]`);
  }
  const report = portPackage(root, outDir, target);
  const refused = report.entries.filter((entry) => entry.status === PORT_STATUS.refused);
  const lines = refused.map((entry) => `refused ${entry.name}: ${entry.reason ?? ''}`);
  const total = `${report.entries.length - refused.length} ported, ${refused.length} refused`;
  const summary = `${total}, ${report.files.length} files`;
  process.stdout.write(`${[...lines, summary].join('\n')}\n`);
}
