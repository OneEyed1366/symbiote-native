// The GENERATED Vue ports of upstream safe-area compile against the adapter's own types
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { buildAngularPort } from './angular/aot-build';
import { PORT_TARGET, portPackage } from './port/port-package';
import type { IPortTarget } from './port/port-package';

const PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url));
const UPSTREAM_SRC = join(PACKAGE_DIR, 'node_modules/react-native-safe-area-context/src');
const ORACLE_DIR = join(PACKAGE_DIR, '.ports/oracle/safe-area-context-typecheck');
const SHIM_FILE = join(ORACLE_DIR, 'shims/vue-sfc.d.ts');
// Codegen specs are Metro's build-time input, read by RN's codegen and never by the app
const CODEGEN_SPECS = 'specs';
const MODULE_FILE = /\.tsx?$/;
const shim = (extension: string, componentType: string): string =>
  `declare module '*.${extension}' {\n  const component: ${componentType};\n  export default component;\n}\n`;
const SFC_SHIM = [
  shim('vue', "import('@vue/runtime-core').Component"),
  shim('svelte', "import('svelte').Component<Record<string, unknown>>"),
].join('');

function moduleFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === CODEGEN_SPECS ? [] : moduleFiles(path);
    return MODULE_FILE.test(entry.name) ? [path] : [];
  });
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
  [PORT_TARGET.svelte]: join(PACKAGE_DIR, '../../adapters/svelte/src/svelte-internal-client.d.ts'),
};

// The libs `fixtures/tsconfig.json` checks the engine with, and the JSX a target's app compiles
function compilerOptions(target: IPortTarget): ts.CompilerOptions {
  const base = join(PACKAGE_DIR, '../../tsconfig.base.json');
  const { config } = ts.readConfigFile(base, ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, PACKAGE_DIR);
  // With a DOM lib solid-js's own `JSX.Element` is a DOM `Node`: adapters/solid/tsconfig.json
  const lib = target === PORT_TARGET.solid ? ['lib.es2022.d.ts'] : ['lib.es2022.d.ts', 'lib.dom.d.ts'];
  const typeRoots = [join(PACKAGE_DIR, 'node_modules/@types')];
  const jsx = { jsx: ts.JsxEmit.Preserve, jsxImportSource: JSX_SOURCE[target] };
  // The adapter's export map resolves against a root, and the repo holds every module read
  const rootDir = join(PACKAGE_DIR, '../..');
  const build = { noEmit: true, composite: false, declaration: false, rootDir };
  return { ...options, ...jsx, ...build, lib, typeRoots, types: ['node'] };
}

function diagnosticsOf(files: string[], outDir: string, target: IPortTarget): string[] {
  const program = ts.createProgram(files, compilerOptions(target));
  return ts.getPreEmitDiagnostics(program).map(diagnostic => {
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ');
    const where = diagnostic.file ? relative(outDir, diagnostic.file.fileName) : '';
    return `${where}: ${message}`;
  });
}

function portTo(target: IPortTarget): string {
  const outDir = join(ORACLE_DIR, target);
  portPackage(UPSTREAM_SRC, outDir, target);
  return outDir;
}

const TARGETS = Object.values(PORT_TARGET);

// Safe-area forwards its ref through a rest spread, so a `ref` read off the props has its own case
const FORWARDING = [
  "import * as React from 'react';",
  "import { Text, View } from 'react-native';",
  'export const Box = React.forwardRef<View, { label: string }>(({ label }, ref) => (',
  '  <View ref={ref}>',
  '    <Text>{label}</Text>',
  '  </View>',
  '));',
].join('\n');

describe('a ref forwarded with no rest spread, as TypeScript', () => {
  it('compiles in the solid port', () => {
    const source = join(ORACLE_DIR, 'forwarding/in');
    const outDir = join(ORACLE_DIR, 'forwarding/solid');
    mkdirSync(source, { recursive: true });
    writeFileSync(join(source, 'index.tsx'), FORWARDING);
    portPackage(source, outDir, PORT_TARGET.solid);

    expect(diagnosticsOf(moduleFiles(outDir), outDir, PORT_TARGET.solid).join('\n')).toBe('');
  });
});

describe.each(TARGETS)('the generated %s safe-area port as TypeScript', target => {
  it('compiles with no error against the adapter', () => {
    const outDir = portTo(target);
    mkdirSync(join(ORACLE_DIR, 'shims'), { recursive: true });
    writeFileSync(SHIM_FILE, SFC_SHIM);

    // Joined, so a failure prints each message
    const files = [...moduleFiles(outDir), SHIM_FILE, AMBIENT_TYPES[target] ?? []].flat();

    expect(diagnosticsOf(files, outDir, target).join('\n')).toBe('');
  });

  it('names no react-native module outside its codegen specs', () => {
    const outDir = portTo(target);

    const offenders = moduleFiles(outDir).filter(file =>
      ts.preProcessFile(ts.sys.readFile(file) ?? '').importedFiles.some(each =>
        each.fileName.startsWith('react-native'),
      ),
    );

    expect(offenders.map(file => relative(outDir, file))).toEqual([]);
  });
});

// `ts.createProgram` reads no template, so Angular's classes also take the build an app runs
describe('the generated angular safe-area port as an app builds it', () => {
  it('passes ngc with strict templates', () => {
    const outDir = portTo(PORT_TARGET.angular);

    expect(() => buildAngularPort(outDir, ['index.ts'], `${outDir}-aot`)).not.toThrow();
  });

  // Without this the case above would also pass on a build that never opens a template
  it('rejects a misspelled name in a template of this very port', () => {
    const outDir = portTo(PORT_TARGET.angular);
    const view = join(outDir, 'SafeAreaView.ts');
    writeFileSync(view, (ts.sys.readFile(view) ?? '').replace('scope.nativeProps()', 'scope.nativeProp()'));

    expect(() => buildAngularPort(outDir, ['index.ts'], `${outDir}-aot`)).toThrow('nativeProp');
  });
});
