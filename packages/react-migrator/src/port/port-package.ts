// Ports a React Native package to one framework: walks it from its entry, writes port and ledger
// Usage: node src/port/port-package.ts <package-src-dir> <out-dir> [target]
import { basename, extname, join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import type { Statement } from '@babel/types';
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
import { PORT_STATUS } from './ledger.ts';
import { PORT_TARGET } from './targets.ts';
import type { IPortTarget } from './targets.ts';
import type { IPortEntry } from './ledger.ts';
import { sfcDialect } from './printers.ts';
import {
  adapterExports,
  androidImportReader,
  intrinsicTags,
  siblingExports,
} from './port-import-surfaces.ts';
import { readPackageFacts } from './package-facts.ts';
import { portReactFile, prepareClassRefs } from './react/port-file.ts';
import { RUNTIME_FILE, runtimeFileOf } from './runtime-files.ts';
import {
  clearOutDir,
  plainFile,
  typedScript,
  writePort,
} from './write-port.ts';
import type { IRuntimeSetup } from './write-port.ts';
import { portFile } from './vue-sfc/port-file.ts';
import type { IPortedFile } from './vue-sfc/port-file.ts';
import { RUNE_EXTENSION } from './vue-sfc/sfc-imports.ts';
import type { IPackageState } from './vue-sfc/sfc-imports.ts';

const SOURCE_EXTENSION = /\.[jt]sx?$/;
// What both bases of an Angular component import
const PORTED_PROPS_FILE = 'ported-props';

type ITargetSetup = IRuntimeSetup & {
  adapterModule: string;
  typeTwins?: IPackageState['typeTwins'];
  hookTwins?: IPackageState['hookTwins'];
};
// The token a child with no view answers a reading parent with, on Solid and Svelte
const CHILD_TOKEN_FILE = 'child-token';
const CHILD_KEY_FILES = ['child-key'];
const DRAWN_CHILD_FILES = [RUNTIME_FILE.PortedComponent, ...CHILD_KEY_FILES];
const CHILDREN_FILES = [
  CHILD_TOKEN_FILE,
  RUNTIME_FILE.Children,
  ...DRAWN_CHILD_FILES,
];
const childCompanions = (
  files: readonly string[],
): IRuntimeSetup['companions'] => ({
  Children: files,
  cloneElement: files,
  isValidElement: files,
});
const drawnChildCompanions = childCompanions(DRAWN_CHILD_FILES);
const SVELTE_PROPS_FILE = `${PORTED_PROPS_FILE}.svelte`;
// What the component of a kept class imports beside itself
const KEPT_ELEMENT_FILES = ['narrow-ref', RUNTIME_FILE.PortedComponent];
const SOLID_DRAW_FILES = [
  ...KEPT_ELEMENT_FILES,
  ...CHILDREN_FILES,
  RUNTIME_FILE.PortedChild,
];
const HANDLE_MEMBER_FILE = 'handle-member';
// Where `I${name}` is not what an adapter calls a `react-native` type. Its `View` props take these,
// and its `IGestureResponderHandlers` is the output of `PanResponder`, every handler required
const NATIVE_TWINS = {
  GestureResponderHandlers: 'IResponderProps',
  LayoutChangeEvent: 'ISymbioteEvent',
};
const vueTarget = {
  adapterModule: '@symbiote-native/vue',
  typeTwins: NATIVE_TWINS,
  runtimeDir: './vue-sfc/',
  companions: {
    ...childCompanions(CHILD_KEY_FILES),
    keptElement: KEPT_ELEMENT_FILES,
    mountHandle: [RUNTIME_FILE.runEffect, HANDLE_MEMBER_FILE],
  },
};
// The adapter a port imports and the folder its copied helpers come from
const TARGET_SETUP: Readonly<Record<IPortTarget, ITargetSetup>> = {
  [PORT_TARGET.vueSfc]: vueTarget,
  [PORT_TARGET.vueTsx]: vueTarget,
  [PORT_TARGET.solid]: {
    adapterModule: '@symbiote-native/solid',
    typeTwins: NATIVE_TWINS,
    runtimeDir: './solid/runtime/',
    hookTwins: {
      useColorScheme: { name: 'createColorScheme' },
      useWindowDimensions: { name: 'createWindowDimensions' },
    },
    companions: {
      ...drawnChildCompanions,
      createState: [RUNTIME_FILE.createSetter],
      keptElement: SOLID_DRAW_FILES,
      DrawNode: [RUNTIME_FILE.keptElement, ...SOLID_DRAW_FILES],
      PortedChild: CHILDREN_FILES,
      childElements: CHILDREN_FILES,
      asChild: CHILDREN_FILES,
    },
  },
  [PORT_TARGET.svelte]: {
    adapterModule: '@symbiote-native/svelte',
    typeTwins: NATIVE_TWINS,
    runtimeDir: './svelte/runtime/',
    companions: {
      ...drawnChildCompanions,
      createContextBridge: ['context-consumer', RUNTIME_FILE.mergeProps],
      mountHandle: [
        runtimeFileOf('runEffect', PORT_TARGET.svelte),
        HANDLE_MEMBER_FILE,
      ],
      textComponent: ['factory-text'],
      keptElement: [
        ...KEPT_ELEMENT_FILES,
        ...CHILDREN_FILES,
        SVELTE_PROPS_FILE,
        'kept-view',
        'drawn-value',
        RUNTIME_FILE.mergeProps,
      ],
      DrawNode: [...KEPT_ELEMENT_FILES, ...CHILDREN_FILES, 'drawn-value'],
      asChild: CHILDREN_FILES,
      childElements: CHILDREN_FILES,
    },
  },
  [PORT_TARGET.angular]: {
    adapterModule: '@symbiote-native/angular',
    runtimeDir: './angular/runtime/',
    // A tag takes children from the template, so Angular names its view props after the element
    typeTwins: { ...NATIVE_TWINS, ViewProps: 'IElementProps' },
    hookTwins: {
      useColorScheme: { name: 'ColorSchemeService', field: 'colorScheme' },
      useWindowDimensions: {
        name: 'WindowDimensionsService',
        field: 'dimensions',
      },
    },
    companions: {
      ...drawnChildCompanions,
      createState: [RUNTIME_FILE.createSetter],
      PortedElement: [PORTED_PROPS_FILE],
      PortedHeadless: [PORTED_PROPS_FILE],
      mountHandle: [RUNTIME_FILE.runEffect, HANDLE_MEMBER_FILE],
      KeptComponent: [
        ...KEPT_ELEMENT_FILES,
        PORTED_PROPS_FILE,
        RUNTIME_FILE.shownValue,
        RUNTIME_FILE.Children,
        ...CHILD_KEY_FILES,
      ],
      shownValue: [
        ...KEPT_ELEMENT_FILES,
        RUNTIME_FILE.Children,
        ...CHILD_KEY_FILES,
      ],
    },
  },
  // A React port copies no helper. `Ref<View>` types the ref to the host view
  [PORT_TARGET.react]: {
    adapterModule: '@symbiote-native/react',
    runtimeDir: './react/',
    typeTwins: { ...NATIVE_TWINS, View: 'IHostInstance' },
  },
};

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
      return out.replace(SOURCE_EXTENSION, '.ts');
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
};

export function portPackage(
  root: string,
  outDir: string,
  target: IPortTarget,
  { entryFile, siblings = {} }: IPortOptions = {},
): IPortReport {
  const readFile = createFileReader();
  const library = readLibrary(root, readFile);
  const state = stateOf(root, target, readFile, { library, siblings });
  const entry = entryOf(root, entryFile);
  const own = reachableFiles(entry, readFile);
  const parsed = readPackageFacts([...own], readFile);
  const parseForPort =
    target === PORT_TARGET.svelte
      ? androidImportReader(entry, readFile, parsed, state.outPathOf)
      : parsed;
  // First, as the package's own files import them
  const borrowed =
    library === null ? [] : borrowedFiles(own, readFile, library);
  const refs =
    target === PORT_TARGET.react ? prepareClassRefs([...own], state) : null;
  let entryOut = state.outPathOf(entry);
  const ported = [...borrowed, ...own].flatMap(file => {
    const carried = typedScript(file, state.outPathOf(file));
    if (carried !== null) {
      if (file === entry) entryOut = carried[0]?.[0] ?? entryOut;
      return carried.map(([path, code]) => plainFile(path, code));
    }
    const result = refs
      ? portReactFile(file, state, refs.get(file) ?? parseForPort(file))
      : portFile(file, state, parseForPort(file));
    if (!refs) state.exportsOf.set(file, result.exports);
    if (file === entry) entryOut = result.outPath;
    return result;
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
  const { positionals } = parseArgs({ allowPositionals: true });
  const [root, outDir, target = PORT_TARGET.vueSfc] = positionals;
  if (!root || !outDir || !isPortTarget(target)) {
    const targets = [...PORT_TARGETS].join('|');
    throw new Error(
      `Usage: node src/port/port-package.ts <package-src-dir> <out-dir> [${targets}]`,
    );
  }
  const report = portPackage(root, outDir, target);
  const refused = report.entries.filter(
    entry => entry.status === PORT_STATUS.refused,
  );
  const lines = refused.map(
    entry => `refused ${entry.name}: ${entry.reason ?? ''}`,
  );
  const total = `${report.entries.length - refused.length} ported, ${refused.length} refused`;
  const summary = `${total}, ${report.files.length} files`;
  process.stdout.write(`${[...lines, summary].join('\n')}\n`);
}
