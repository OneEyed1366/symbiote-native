import babel from '@babel/core';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import solidPlugin from 'vite-plugin-solid';
import {
  babelStep,
  compileVueSfc,
  EXAMPLE_IMPORTS,
  symbioteVueJsx,
  TSX_SYNTAX,
  REANIMATED_ALIAS,
  REANIMATED_SOLID_ALIAS,
  REANIMATED_SOLID_TESTS,
  REANIMATED_SVELTE_TESTS,
  REANIMATED_SVELTE_WORKLETS,
  REANIMATED_TESTS,
  REANIMATED_VUE_SFC,
  REANIMATED_VUE_TSX,
  REANIMATED_WORKLETS,
  SVELTE_MODULES,
  WORKLETS_NATIVE_SIBLINGS,
} from './vitest.reanimated';
import { MIGRATOR_IMPORTS, MIGRATOR_INLINE } from './vitest.migrator';
// `SVELTE_MODULES` also compiles the `.svelte` files react-migrator writes

// Root unit/integration runner, tests are co-located with what they exercise
// `@symbiote-native/*` resolve to raw `src/*.ts`, so they are inlined. `examples/*` is out of scope

// A single `react` copy is enforced by pnpm-workspace.yaml `overrides`, else "Invalid hook call"

const INCLUDE_ALL = [
  'core/**/src/**/*.test.{ts,tsx}',
  'adapters/**/src/**/*.test.{ts,tsx}',
  // A Metro transformer is a hand-authored package-root .cjs, so its test sits at the same level
  'adapters/*/*.test.{ts,tsx}',
  'packages/**/src/**/*.test.{ts,tsx}',
  ...(process.env.INCLUDE_MIGRATOR_TESTS ? ['apps/react-migrator/src/**/*.test.{ts,tsx}'] : []),
  ...(process.env.MIGRATOR_ORACLE
    ? ['apps/react-migrator/.ports/*/oracle/**/*.test.{ts,tsx}']
    : []),
  // Cross-cutting checks that read several packages' sources and assert a contract between them
  'tests/**/*.test.{ts,tsx}',
];

// Benchmarks sit next to the tests of what they time, scoped so two projects do not run them twice
const BENCH_ALL = [
  'core/**/src/**/*.bench.ts',
  'adapters/**/src/**/*.bench.ts',
  'packages/**/src/**/*.bench.ts',
];
const SVELTE_BENCH = ['adapters/svelte/**/*.bench.ts'];

// Tests react-migrator derives into its scratch ports run only when its oracle asks for them
const ORACLE_SCRATCH = process.env.MIGRATOR_ORACLE
  ? []
  : ['**/.ports/*/oracle/**'];

// `**/e2e/**` keeps the Detox on-device suite (jest-based) out of the run
const EXCLUDE_ALL = [
  '**/node_modules/**',
  '**/build/**',
  '**/e2e/**',
  ...(process.env.INCLUDE_MIGRATOR_TESTS || process.env.MIGRATOR_ORACLE
    ? []
    : ['apps/react-migrator/**']),
  ...ORACLE_SCRATCH,
];

// Everything that mounts Svelte, including each package's `src/svelte/**` smokes
// Find new ones with `grep -rl --include='*.test.ts' svelte core packages adapters`
const SVELTE_TESTS = [
  'adapters/svelte/**/*.test.{ts,tsx}',
  'packages/**/src/svelte/**/*.test.{ts,tsx}',
];
// The migrator imports the `.svelte` files it wrote, so they compile on import, not by a harness
const MIGRATOR_SVELTE_TESTS = [
  'apps/react-migrator/src/svelte/**/*.test.ts',
  'apps/react-migrator/.ports/*/oracle/svelte/**/*.test.ts',
];

// Everything that compiles Solid JSX, which tsc leaves as `preserve` for the app's Metro to compile
// The plugin pins the same two options as adapters/solid/babel-preset.cjs, they must not drift
const SOLID_TESTS = [
  'adapters/solid/**/*.test.{ts,tsx}',
  'packages/**/src/solid/**/*.test.{ts,tsx}',
  'apps/react-migrator/src/solid/**/*.test.{ts,tsx}',
  // The migrator's one scenario for all targets sits under `src/core`, and mounts Solid there too
  'apps/react-migrator/.ports/*/oracle/solid/**/*.test.ts',
];

// Without `dev: false` two solid-js builds load and signals never reach the renderer's effects
// `conditions: ['browser']` picks the client build, see the svelte note below
const SOLID_TRANSFORM = solidPlugin({
  dev: false,
  hot: false,
  solid: {
    moduleName: '@symbiote-native/solid/renderer',
    generate: 'universal',
  },
});

// Vitest imports Angular adapter source directly, so Oxc lowers its legacy decorators first
// The production AOT path is still ngc partial compilation

// RN's source is Flow, which Rolldown cannot parse, a test reaching it dies on `Parse failure`
// Stripping the types here is what lets a hand-written port give way to the upstream module
// Hermes' parser, not `@babel/preset-flow`, which dies on the conditional type in `flattenStyle`
const require_ = createRequire(import.meta.url);
const HERMES_SYNTAX = require_.resolve('babel-plugin-syntax-hermes-parser');
const FLOW_STRIP = require_.resolve('@babel/plugin-transform-flow-strip-types');

// RN mixes ESM `import` with a top-level `require('./X')` in one file (`PanResponder.js:15`)
// Vite leaves the require, so Node loads the next hop raw, as Flow, hence hoisting it to an import
const requireToImport = ({ types: t }: { types: typeof babel.types }) => ({
  visitor: {
    CallExpression(path: babel.NodePath<babel.types.CallExpression>, state) {
      if (!t.isIdentifier(path.node.callee, { name: 'require' })) return;
      const [arg] = path.node.arguments;
      if (!t.isStringLiteral(arg)) return;
      if (path.scope.getBinding('require')) return;
      const ns = path.scope.generateUidIdentifier('req');
      // A namespace is not callable, so a CJS target is read through `.default`
      // RN writes `require('./X').default` against its own ESM files, a second unwrap is undefined
      const callerUnwraps =
        path.parentPath.isMemberExpression({ computed: false }) &&
        t.isIdentifier(path.parentPath.node.property, { name: 'default' });
      state.file.path.unshiftContainer(
        'body',
        t.importDeclaration(
          [t.importNamespaceSpecifier(ns)],
          t.stringLiteral(arg.value),
        ),
      );
      path.replaceWith(
        callerUnwraps
          ? ns
          : t.logicalExpression(
              '??',
              t.memberExpression(ns, t.identifier('default')),
              ns,
            ),
      );
    },
  },
});

// Not just `react-native/`: its Flow reaches into sibling `@react-native/*` packages
const RN_SOURCE =
  /\/node_modules\/(react-native|@react-native\/[^/]+)\/.*\.jsx?$/;

const REACT_NATIVE_FLOW = {
  name: 'strip-flow-from-react-native',
  enforce: 'pre' as const,
  async transform(code: string, id: string) {
    if (!RN_SOURCE.test(id.split('?')[0])) return null;
    const out = await babel.transformAsync(code, {
      filename: id,
      babelrc: false,
      configFile: false,
      sourceMaps: true,
      plugins: [
        [HERMES_SYNTAX, { parseLangTypes: 'flow' }],
        FLOW_STRIP,
        requireToImport,
      ],
    });
    return out?.code == null ? null : { code: out.code, map: out.map };
  },
};

// The `Platform.js` shim imports `./Platform`, Metro picks the platform file and Vite loops back
// The default is then undefined, so the import is pinned to `.ios.js`
const RN_PLATFORM_IOS = require_.resolve(
  'react-native/Libraries/Utilities/Platform.ios.js',
);

// `isTesting: false` stands in for a device, `true` switches animations off engine-wide
const PLATFORM_CONSTANTS = {
  forceTouchAvailable: false,
  interfaceIdiom: 'phone',
  isTesting: false,
  osVersion: '26.5',
  reactNativeVersion: { major: 0, minor: 86, patch: 0, prerelease: null },
  systemName: 'iOS',
};

// The native modules RN asks `TurboModuleRegistry` for, by name
// A name missing here is `null` for `get` and a throw for `getEnforcing`, as on a binary without it
const SIMULATOR_SCREEN = { width: 390, height: 844, scale: 3, fontScale: 1 };
type IStubbedModule = { constants?: object; returns?: Record<string, unknown> };
const STUBBED_NATIVE_MODULES: Record<string, IStubbedModule> = {
  PlatformConstants: { constants: PLATFORM_CONSTANTS },
  DeviceInfo: {
    constants: {
      Dimensions: { window: SIMULATOR_SCREEN, screen: SIMULATOR_SCREEN },
    },
  },
  I18nManager: { constants: { isRTL: false, doLeftAndRightSwapInRTL: true } },
  Appearance: { returns: { getColorScheme: 'light' } },
  AppState: { constants: { initialAppState: 'active' } },
  SettingsManager: { constants: { settings: { foo: 1 } } },
  DeviceEventManager: {},
  LinkingManager: {
    returns: {
      openURL: { $promise: undefined },
      canOpenURL: { $promise: true },
      getInitialURL: { $promise: null },
      openSettings: { $promise: undefined },
    },
  },
  AlertManager: {},
  Vibration: {},
  ToastAndroid: {
    constants: { SHORT: 0, LONG: 1, TOP: 49, BOTTOM: 81, CENTER: 17 },
  },
  ActionSheetManager: {},
  ShareModule: {},
  PermissionsAndroid: {},
  UIManager: {},
  DevSettings: {},
  StatusBarManager: { constants: { HEIGHT: 20 } },
};
const REGISTRY_ID = '\0symbiote:rn-turbo-module-registry';
const NATIVE_MODULES_ID = '\0symbiote:rn-native-modules';

// `getConstants` answers `constants`, a method in `returns` answers its value
// A `{ $promise: v }` value settles as a promise, calls land in `__symbioteNativeCalls`
const REGISTRY_SOURCE = `const modules = ${JSON.stringify(STUBBED_NATIVE_MODULES)};
const settle = value =>
  value !== null && typeof value === 'object' && '$promise' in value
    ? Promise.resolve(value.$promise)
    : value;
function stub(name) {
  const { constants = {}, returns = {} } = modules[name];
  return new Proxy({ getConstants: () => constants }, {
    get(target, key) {
      if (key in target || typeof key !== 'string' || key === 'then') return target[key];
      return (...args) => {
        (globalThis.__symbioteNativeCalls ??= []).push({ module: name, method: key, args });
        return settle(returns[key]);
      };
    },
  });
}
export function get(name) {
  return name in modules ? stub(name) : null;
}
export function getEnforcing(name) {
  if (name in modules) return stub(name);
  throw new Error("TurboModuleRegistry.getEnforcing(...): '" + name + "' could not be found.");
}
export default { get, getEnforcing };`;

// Metro picks `X.ios.js` for `./X`, so RN's own files get the same pin as `Platform`
function iosVariantOf(source: string, importer: string): string | null {
  if (!source.startsWith('.')) return null;
  const variant = resolve(dirname(importer.split('?')[0]), `${source}.ios.js`);
  return existsSync(variant) ? variant : null;
}

const REACT_NATIVE_PLATFORM = {
  name: 'react-native-platform-ios',
  enforce: 'pre' as const,
  resolveId(source: string, importer: string | undefined) {
    if (source === REGISTRY_ID || source === NATIVE_MODULES_ID) return source;
    if (importer == null) return null;
    if (!RN_SOURCE.test(importer.split('?')[0])) return null;
    if (/(^|\/)TurboModuleRegistry$/.test(source)) return REGISTRY_ID;
    if (/(^|\/)BatchedBridge\/NativeModules$/.test(source)) {
      return NATIVE_MODULES_ID;
    }
    if (/(^|\/)Platform(\.js)?$/.test(source)) return RN_PLATFORM_IOS;
    return iosVariantOf(source, importer);
  },
  load(id: string) {
    if (id === REGISTRY_ID) return REGISTRY_SOURCE;
    return id === NATIVE_MODULES_ID ? 'export default {};' : null;
  },
};

// A Vue SFC the react-migrator wrote goes through the compile Metro runs, as an app would load it
const MIGRATOR_PORT_SFC = /\/apps\/react-migrator\/\.ports\/.*\.vue$/;
const MIGRATOR_VUE_SFC = {
  name: 'vue-sfc-for-react-migrator-ports',
  enforce: 'pre' as const,
  async transform(code: string, id: string) {
    const file = id.split('?')[0];
    return MIGRATOR_PORT_SFC.test(file)
      ? { code: await compileVueSfc(code, file) }
      : null;
  },
};

// A Vue TSX module it wrote gets the JSX pair a vue-tsx app's babel.config.js lists
const MIGRATOR_PORT_TSX =
  /\/apps\/react-migrator\/\.ports\/.*\/vue-tsx\/.*\.tsx$/;
const MIGRATOR_VUE_TSX = babelStep({
  name: 'vue-jsx-for-react-migrator-ports',
  enforce: 'pre',
  matches: file => MIGRATOR_PORT_TSX.test(file),
  syntax: TSX_SYNTAX,
  plugins: [...symbioteVueJsx()],
});

const SHARED = {
  oxc: { decorator: { legacy: true } },
  plugins: [
    REACT_NATIVE_FLOW,
    REACT_NATIVE_PLATFORM,
    MIGRATOR_VUE_SFC,
    MIGRATOR_VUE_TSX,
    ...MIGRATOR_IMPORTS,
  ],
  test: {
    environment: 'node' as const,
    // `vitest.setup.ts` defines `__DEV__`, which react-native's own source reads bare
    setupFiles: ['./vitest.setup.ts', './vitest.rn-host.setup.ts'],
    server: {
      deps: { inline: [/@symbiote-native\//, /react-native/, MIGRATOR_INLINE] },
    },
  },
};

// solid-js splits its "." export on a `browser` condition, and the SSR runtime throws in `mount()`
// Vitest reads `ssr.resolve.conditions`, so both `resolve` and `ssr.resolve` set it

// Scoped per project: `less`/`sass`/`stylus` list a `browser` key first in their exports
// A global condition would resolve them to browser bundles that fail under Node
const BROWSER_CONDITIONS = {
  resolve: { conditions: ['browser'] },
  ssr: { resolve: { conditions: ['browser'] } },
};

// Условие `svelte-custom-renderer` включает сборку рантайма с `svelte/renderer`
const SVELTE_CONDITIONS = {
  resolve: { conditions: ['svelte-custom-renderer'] },
  ssr: { resolve: { conditions: ['svelte-custom-renderer'] } },
};

export default defineConfig({
  ...SHARED,
  test: {
    ...SHARED.test,
    projects: [
      {
        ...SHARED,
        plugins: [
          REACT_NATIVE_FLOW,
          REACT_NATIVE_PLATFORM,
          REANIMATED_WORKLETS,
          WORKLETS_NATIVE_SIBLINGS,
          REANIMATED_VUE_TSX,
          REANIMATED_VUE_SFC,
          EXAMPLE_IMPORTS,
        ],
        resolve: { alias: REANIMATED_ALIAS },
        test: {
          ...SHARED.test,
          name: 'reanimated',
          include: REANIMATED_TESTS,
          exclude: [
            ...EXCLUDE_ALL,
            ...REANIMATED_SVELTE_TESTS,
            ...REANIMATED_SOLID_TESTS,
          ],
        },
      },
      {
        ...SHARED,
        ...BROWSER_CONDITIONS,
        plugins: [
          REACT_NATIVE_FLOW,
          REACT_NATIVE_PLATFORM,
          REANIMATED_WORKLETS,
          WORKLETS_NATIVE_SIBLINGS,
          SOLID_TRANSFORM,
          EXAMPLE_IMPORTS,
        ],
        resolve: {
          ...BROWSER_CONDITIONS.resolve,
          alias: REANIMATED_SOLID_ALIAS,
        },
        test: {
          ...SHARED.test,
          name: 'reanimated-solid',
          include: REANIMATED_SOLID_TESTS,
          exclude: EXCLUDE_ALL,
        },
      },
      {
        ...SHARED,
        ...BROWSER_CONDITIONS,
        plugins: [
          REACT_NATIVE_FLOW,
          REACT_NATIVE_PLATFORM,
          REANIMATED_WORKLETS,
          WORKLETS_NATIVE_SIBLINGS,
          SVELTE_MODULES,
          REANIMATED_SVELTE_WORKLETS,
          EXAMPLE_IMPORTS,
        ],
        resolve: {
          ...SVELTE_CONDITIONS.resolve,
          alias: REANIMATED_ALIAS,
        },
        test: {
          ...SHARED.test,
          name: 'reanimated-svelte',
          include: REANIMATED_SVELTE_TESTS,
          exclude: EXCLUDE_ALL,
        },
      },
      {
        ...SHARED,
        ...SVELTE_CONDITIONS,
        test: {
          ...SHARED.test,
          setupFiles: [...SHARED.test.setupFiles, './vitest.svelte.setup.ts'],
          name: 'svelte',
          include: SVELTE_TESTS,
          exclude: [
            ...EXCLUDE_ALL,
            ...REANIMATED_SVELTE_TESTS,
            ...MIGRATOR_SVELTE_TESTS,
          ],
          benchmark: { include: SVELTE_BENCH, exclude: EXCLUDE_ALL },
        },
      },
      {
        ...SHARED,
        ...SVELTE_CONDITIONS,
        plugins: [...SHARED.plugins, SVELTE_MODULES],
        test: {
          ...SHARED.test,
          // The oracle's derived tests compile a probe component themselves
          setupFiles: [...SHARED.test.setupFiles, './vitest.svelte.setup.ts'],
          name: 'migrator-svelte',
          include: MIGRATOR_SVELTE_TESTS,
          exclude: EXCLUDE_ALL,
        },
      },
      {
        ...SHARED,
        ...BROWSER_CONDITIONS,
        // `plugins` is replaced, not merged, so every react-native plugin is restated here
        plugins: [
          REACT_NATIVE_FLOW,
          REACT_NATIVE_PLATFORM,
          SOLID_TRANSFORM,
          ...MIGRATOR_IMPORTS,
        ],
        test: {
          ...SHARED.test,
          name: 'solid',
          include: SOLID_TESTS,
          exclude: [...EXCLUDE_ALL, ...REANIMATED_SOLID_TESTS],
        },
      },
      {
        ...SHARED,
        test: {
          ...SHARED.test,
          name: 'default',
          include: INCLUDE_ALL,
          exclude: [
            ...EXCLUDE_ALL,
            ...SVELTE_TESTS,
            ...MIGRATOR_SVELTE_TESTS,
            ...SOLID_TESTS,
            ...REANIMATED_TESTS,
          ],
          benchmark: {
            include: BENCH_ALL,
            exclude: [...EXCLUDE_ALL, ...SVELTE_BENCH],
          },
        },
      },
    ],
  },
});
