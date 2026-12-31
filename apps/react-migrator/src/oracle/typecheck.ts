// tsc over a generated copy, against the adapter's own types, as an app of its target checks it
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { URL, fileURLToPath } from 'node:url';
import ts from 'typescript';
import { filesUnder, plainTwinOf } from '../source-graph.ts';
import { PORT_TARGET } from '../port/targets.ts';
import type { IPortTarget } from '../port/targets.ts';
import {
  isReported,
  sourceName,
  SVELTE_COMPONENT,
  withSvelteFiles,
} from './svelte-files.ts';
import { createVueProgram } from './vue-files.ts';

const PACKAGE_DIR = fileURLToPath(new URL('../..', import.meta.url));
// Codegen specs are Metro's build-time input, read by RN's codegen and never by the app
const CODEGEN_SPECS = 'specs';
const MODULE_FILE = /\.tsx?$/;
const declareSfc = (extension: string, componentType: string): string =>
  `declare module '*.${extension}' {\n  const component: ${componentType};\n  export default component;\n}\n`;
const SFC_TYPES = [
  declareSfc('vue', "import('@vue/runtime-core').Component"),
  declareSfc('svelte', SVELTE_COMPONENT),
].join('');

export function moduleFiles(dir: string): string[] {
  return filesUnder(dir).filter(
    file =>
      MODULE_FILE.test(file) &&
      !relative(dir, file).split(sep).includes(CODEGEN_SPECS),
  );
}

// The JSX namespace an app of each target type-checks against
const JSX_SOURCE: Readonly<Record<IPortTarget, string>> = {
  [PORT_TARGET.vueSfc]: '@symbiote-native/vue',
  [PORT_TARGET.vueTsx]: '@symbiote-native/vue',
  [PORT_TARGET.solid]: '@symbiote-native/solid',
  [PORT_TARGET.svelte]: '@symbiote-native/svelte',
  [PORT_TARGET.angular]: '@symbiote-native/angular',
  [PORT_TARGET.react]: '@symbiote-native/react',
};

// Ambient types an adapter's source needs, which its own tsconfig picks up from its folder
const AMBIENT_TYPES: Partial<Record<IPortTarget, string>> = {
  [PORT_TARGET.solid]: join(PACKAGE_DIR, '../../core/engine/src/globals.d.ts'),
  [PORT_TARGET.svelte]: join(
    PACKAGE_DIR,
    '../../adapters/svelte/src/svelte-internal-client.d.ts',
  ),
};

// Structural DOM shapes for guarded web branches, written only for a target without DOM lib
const SOLID_WEB_GLOBALS = [
  'interface HTMLDivElement { setAttribute(qualifiedName: string, value: string): void }',
  'declare const window: { readonly document: { readonly createElement: unknown } };',
  'declare const navigator: { readonly product: string };',
  // Matches `lib.dom.d.ts` `TimerHandler` overload for `setTimeout` callbacks
  'declare function setTimeout(handler: string | Function, timeout?: number, ...arguments: any[]): number;',
  '',
].join('\n');

// What an app has in place of node's types: React Native's globals, `process` as Metro inlines it
const RN_GLOBALS = join(
  PACKAGE_DIR,
  '../../node_modules/react-native/src/types/globals.d.ts',
);
const PROCESS_TYPE =
  'declare const process: { env: Record<string, string | undefined> };\n';

type IPaths = Record<string, string[]>;

// The libs `fixtures/tsconfig.json` checks the engine with, and the JSX a target's app compiles
function compilerOptions(
  target: IPortTarget,
  paths: IPaths,
  platform: 'android' | 'ios',
): ts.CompilerOptions {
  const base = join(PACKAGE_DIR, '../../tsconfig.base.json');
  const { config } = ts.readConfigFile(base, ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(
    config,
    ts.sys,
    PACKAGE_DIR,
  );
  // With a DOM lib solid-js's own `JSX.Element` is a DOM `Node`: adapters/solid/tsconfig.json
  const lib =
    target === PORT_TARGET.solid
      ? ['lib.es2022.d.ts']
      : ['lib.es2022.d.ts', 'lib.dom.d.ts'];
  const typeRoots = [join(PACKAGE_DIR, 'node_modules/@types')];
  const jsx = { jsx: ts.JsxEmit.Preserve, jsxImportSource: JSX_SOURCE[target] };
  // The adapter's export map resolves against a root, and the repo holds every module read
  const rootDir = join(PACKAGE_DIR, '../..');
  const build = { noEmit: true, composite: false, declaration: false, rootDir };
  return {
    ...options,
    ...jsx,
    ...build,
    // React Native's TypeScript config includes JavaScript modules
    allowJs: true,
    lib,
    typeRoots,
    // An app has none: its timers and `process` come from `RN_GLOBALS` and `PROCESS_TYPE`
    types: [],
    // Set by `expo-module-scripts/tsconfig.base.json`, which `expo-asset` builds with.
    // Some of upstream's `@ts-expect-error` answer only to it
    noUnusedLocals: true,
    // Upstream writes no `override`, which our base config asks for
    noImplicitOverride: false,
    // Metro resolves platform-specific first, then `.native`, then plain; tsc needs the same order
    moduleSuffixes: [`.${platform}`, '.native', ''],
    paths: { ...options.paths, ...paths },
  };
}

// Upstream's own types fail some checks of ours, so only what the copy adds is its own
export function addedErrors(copy: string[], upstream: string[]): string[] {
  // A port writes the `.ts` file of upstream as `.tsx`, or as `.runes.svelte.ts` for a rune
  const keyOf = (error: string): string =>
    error.replace(
      /^(.*?)(?:\.runes\.svelte\.ts|\.tsx?|\.svelte|\.vue):/,
      '$1:',
    );
  const unmatched = upstream.map(keyOf);
  return copy.filter(error => {
    const at = unmatched.indexOf(keyOf(error));
    if (at < 0) return true;
    unmatched.splice(at, 1);
    return false;
  });
}

const WEB_MODULE_FILE = /\.web\.[^.]+$/;
// Metro never bundles `*.web.*` or `web/` implementations into a native bundle; native code
// pulls them into the TS Program only through `import type`, whose exported types still check
function isWebOnlyRelative(relPath: string): boolean {
  const parts = relPath.split(/[\\/]/);
  return (
    parts.slice(0, -1).includes('web') ||
    WEB_MODULE_FILE.test(parts.at(-1) ?? '')
  );
}

// Keep diagnostic filtering apart from program creation so each step stays readable
function portDiagnostics(program: ts.Program, outDir: string): string[] {
  // A plain file beside a `.native` one gives tsc its types and never runs on a phone
  const twins = new Set(
    filesUnder(outDir).flatMap(file => plainTwinOf(file) ?? []),
  );
  // A file outside the copy has its own tsc, and an app takes it built
  const isOutside = (file: string): boolean =>
    file !== '' && relative(outDir, file).startsWith('..');
  const own = ts.getPreEmitDiagnostics(program).filter(diagnostic => {
    const file = diagnostic.file?.fileName ?? '';
    const webOnly = isWebOnlyRelative(relative(outDir, file));
    return (
      !twins.has(file) && !isOutside(file) && !webOnly && isReported(diagnostic)
    );
  });
  return own.map(diagnostic => {
    const message = ts.flattenDiagnosticMessageText(
      diagnostic.messageText,
      ' ',
    );
    const where = diagnostic.file
      ? sourceName(relative(outDir, diagnostic.file.fileName))
      : '';
    return `${where}: ${message}`;
  });
}

// One line per diagnostic: the file inside the port and what tsc says of it
export function typecheckPort(
  outDir: string,
  target: IPortTarget,
  paths: IPaths = {},
  {
    platform = 'android',
    entry,
  }: { platform?: 'android' | 'ios'; entry?: string } = {},
): string[] {
  // Beside the port and not in it, so the port stays what the migrator wrote
  const ambientDir = `${outDir}-ambient`;
  mkdirSync(ambientDir, { recursive: true });
  const sfcTypes = join(ambientDir, 'sfc.d.ts');
  const processType = join(ambientDir, 'process.d.ts');
  writeFileSync(sfcTypes, SFC_TYPES);
  writeFileSync(processType, PROCESS_TYPE);
  const webGlobals = join(ambientDir, 'web-globals.d.ts');
  if (target === PORT_TARGET.solid)
    writeFileSync(webGlobals, SOLID_WEB_GLOBALS);
  const ambient = [
    sfcTypes,
    processType,
    RN_GLOBALS,
    AMBIENT_TYPES[target] ?? [],
    ...(target === PORT_TARGET.solid ? [webGlobals] : []),
  ].flat();
  const options = compilerOptions(target, paths, platform);
  const svelte = withSvelteFiles(outDir, options);
  const vueFiles = filesUnder(outDir).filter(file => file.endsWith('.vue'));
  const createProgram =
    vueFiles.length > 0 ? createVueProgram : ts.createProgram;
  const files = [...moduleFiles(outDir), ...vueFiles, ...svelte.files];
  const roots =
    entry === undefined
      ? files
      : [join(outDir, entry), ...files.filter(file => file.endsWith('.d.ts'))];
  const program = createProgram({
    rootNames: [...roots, ...ambient],
    options,
    host: svelte.host,
  });
  const diagnostics = portDiagnostics(program, outDir);
  const svelteErrors = svelte.errors.filter(error => {
    const colon = error.indexOf(':');
    return colon < 0 || !isWebOnlyRelative(error.slice(0, colon));
  });
  return [...svelteErrors, ...diagnostics];
}
