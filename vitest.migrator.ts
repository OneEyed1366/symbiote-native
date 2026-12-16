// Imports of a react-migrator port or upstream copy sent where the repo can load them
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { VUE_ENTRY, VUE_RUNTIME } from './vitest.reanimated';

const MIGRATOR_PORT = /\/packages\/react-migrator\/\.ports\//;
// A module made here for a port, which asks for the runtime as the port does
const PORT_MODULE = /for-react-migrator-ports$/;
// In an oracle run a library upstream imports (`expo-application`) and a package of ours that a
// port imports load the runtime too, so they get the same one; the real runtime stays itself
const EXPO_CORE_ITSELF = /\/expo-modules-core\//;
const isPortImport = (importer: string | undefined): boolean =>
  importer != null &&
  (MIGRATOR_PORT.test(importer) ||
    PORT_MODULE.test(importer) ||
    (!!process.env.MIGRATOR_ORACLE && !EXPO_CORE_ITSELF.test(importer)));

// One import of a port sent elsewhere, every other importer keeps it
const portImport = (specifier: string, target: string) => ({
  name: `${specifier}-for-react-migrator-ports`,
  enforce: 'pre' as const,
  resolveId(
    this: { resolve: (...args: unknown[]) => Promise<unknown> },
    source: string,
    importer: string | undefined,
  ) {
    return source === specifier && isPortImport(importer)
      ? this.resolve(target, importer)
      : null;
  },
});

const EXPO_CORE_STAND_IN = resolve(
  import.meta.dirname,
  'packages/react-migrator/src/oracle/expo-core.stand-in.ts',
);
const EXPO_LIBRARY_SRC = resolve(
  createRequire(
    resolve(import.meta.dirname, 'packages/brightness/package.json'),
  ).resolve('expo-modules-core/package.json'),
  '../src',
);
// The hook files of the library run as written: they ask React and nothing native
const EXPO_PERMISSIONS_HOOK = resolve(EXPO_LIBRARY_SRC, 'PermissionsHook.ts');
const EXPO_SHARED_OBJECT_HOOK = resolve(
  EXPO_LIBRARY_SRC,
  'hooks/useReleasingSharedObject.ts',
);
// `useEvent` only `expo` has, so a port is given the migrator's own copy of it
const EXPO_EVENT_HOOK = resolve(
  import.meta.dirname,
  'packages/react-migrator/src/port/stand-ins/useEvent.ts',
);

// A module a port imports that no package here can be loaded for, made of the lines given
const portModule = (specifier: string, lines: string[]) => {
  const id = `\0${specifier}-for-react-migrator-ports`;
  return {
    name: `${specifier}-for-react-migrator-ports`,
    enforce: 'pre' as const,
    resolveId(source: string, importer: string | undefined) {
      return source === specifier && isPortImport(importer) ? id : null;
    },
    load(loaded: string) {
      return loaded === id ? lines.join('\n') : null;
    },
  };
};

const exportFrom = (name: string, file: string): string =>
  `export { ${name} } from ${JSON.stringify(file)};`;
const exportAllFrom = (file: string): string =>
  `export * from ${JSON.stringify(file)};`;

export const MIGRATOR_IMPORTS = [
  // A port's JSX imports `vue`, which a vue-tsx app's metro.config.js points at the runtime package
  portImport(VUE_ENTRY, VUE_RUNTIME),
  portModule('expo-modules-core', [
    exportFrom('useReleasingSharedObject', EXPO_SHARED_OBJECT_HOOK),
    exportAllFrom(EXPO_CORE_STAND_IN),
  ]),
  // The real package reads the host's `NativeModules` as it loads, and a headless run has none
  // `ExecutionEnvironment` is what a library compares the host's against, and a phone build is bare
  portModule('expo-constants', [
    'export default {};',
    "export const ExecutionEnvironment = { Bare: 'bare', Standalone: 'standalone', StoreClient: 'storeClient' };",
  ]),
  // Node has `AbortController`, and the polyfill's own file cannot be found by its ESM path
  portModule('abort-controller/polyfill', ['export {};']),
  // Upstream's unchanged copy imports `expo`, which no package here installs
  portModule('expo', [
    exportFrom('createPermissionHook', EXPO_PERMISSIONS_HOOK),
    exportFrom('useEvent', EXPO_EVENT_HOOK),
    // Through the module a test may fake, as `expo` re-exports the runtime
    "export * from 'expo-modules-core';",
  ]),
];

// Library sources vitest has to transform: Node strips no types under `node_modules`
// An oracle run also takes the libraries upstream imports, so they load the runtime it fakes
export const MIGRATOR_INLINE = process.env.MIGRATOR_ORACLE
  ? /\/node_modules\/expo-(?!modules-core\/)[^/]+\/(src|build)\/|expo-modules-core\/src\//
  : /expo-modules-core\/src\//;
