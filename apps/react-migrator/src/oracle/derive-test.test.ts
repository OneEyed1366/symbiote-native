// A hand test of our port turned into a test of upstream or of a generated copy
import { describe, expect, it } from 'vitest';
import { deriveTest } from './derive-test';

const PLAN = {
  seamModule: '/repo/oracle/native-seam.ts',
  nativeFile: '/repo/copy/ExpoThing',
  unitFile: '/repo/copy/Thing',
  events: { addThingListener: 'onThing' },
  renames: {},
  sourceDir: '/repo/hand',
  mountModule: '/repo/shared/mount-react.fixture',
  componentMountModule: '/repo/shared/mount-component-react.fixture',
};

const CORE_MOCK = [
  "vi.mock('../../../core', () => ({",
  '  addThingListener: addListener,',
  '}));',
].join('\n');

const CASE = "it('keeps its words', () => expect(1).toBe(1));";

const handTest = (...lines: string[]): string => lines.join('\n');

describe('derived test', () => {
  it('mocks the native file of the target with a seam built from the hand mock', () => {
    const derived = deriveTest(
      handTest("import { useThing } from './index';", CORE_MOCK, CASE),
      PLAN,
    );

    expect(derived).toContain(
      "vi.mock('/repo/copy/ExpoThing', async () => (await import('/repo/oracle/native-seam.ts'))" +
        '.seamFromCoreMock((() => ({\n  addThingListener: addListener,\n}))(), ' +
        '{"addThingListener":"onThing"}))',
    );
    expect(derived).not.toContain('../../../core');
  });

  // The hand mock loads a helper of ours in its factory, so the factory answers with a promise
  it('waits for the factory of a mock that is async', () => {
    const derived = deriveTest(
      handTest(
        "import { useThing } from './index';",
        "vi.mock('../../../core', async () => ({ addThingListener: addListener }));",
        CASE,
      ),
      PLAN,
    );

    expect(derived).toContain(
      '.seamFromCoreMock(await (async () => ({ addThingListener: addListener }))(), ',
    );
  });

  it('takes a mock of our native-module file as the module itself', () => {
    const derived = deriveTest(
      handTest(
        "vi.mock('./native-module', () => ({ expoThing: FAKE }));",
        "const { getThing } = await import('./thing');",
      ),
      PLAN,
    );

    expect(derived).toContain(
      '.seamFromModuleMock((() => ({ expoThing: FAKE }))()))',
    );
    expect(derived).toContain("await import('/repo/copy/Thing')");
  });

  // The native module is already the test's own fake there, one the entry loads as it is
  it('needs no mock of ours where the test fakes the runtime itself', () => {
    const derived = deriveTest(
      handTest(
        "vi.mock('expo-modules-core', () => ({ requireNativeModule: () => FAKE }));",
        "const { getThing } = await import('./thing');",
      ),
      PLAN,
    );

    expect(derived).toContain("await import('/repo/copy/Thing')");
    expect(derived).toContain('requireNativeModule: () => FAKE');
  });

  describe('names taken from a dynamic import', () => {
    const NATIVE_MOCK =
      "vi.mock('./native-module', () => ({ expoThing: FAKE }));";
    const withNames = (names: string): string =>
      handTest(NATIVE_MOCK, `const { ${names} } = await import('./thing');`);

    it('are spelled as the target exports them, under the local name', () => {
      const plan = { ...PLAN, renames: { createThing: 'useThing' } };

      expect(deriveTest(withNames('createThing, other'), plan)).toContain(
        'const { useThing: createThing, other } = await import(',
      );
    });

    it('rename only the key of a name already written with a local one', () => {
      const plan = { ...PLAN, renames: { createThing: 'useThing' } };

      expect(deriveTest(withNames('createThing: make'), plan)).toContain(
        'const { useThing: make } = await import(',
      );
    });

    it('become `injectX` for an angular copy', () => {
      const plan = { ...PLAN, hasInjectedHooks: true };

      expect(deriveTest(withNames('useThing'), plan)).toContain(
        'const { injectThing: useThing } = await import(',
      );
    });

    it('follow the name an import was written with, not the local it is kept under', () => {
      const plan = { ...PLAN, hasInjectedHooks: true };
      const source = handTest(
        "import { useAuthRequest as useGoogleAuthRequest } from './index';",
        CORE_MOCK,
        CASE,
      );

      expect(deriveTest(source, plan)).toContain(
        'injectAuthRequest as useGoogleAuthRequest',
      );
    });

    it('stay as written where the target has them under the same name', () => {
      expect(deriveTest(withNames('getThing'), PLAN)).toContain(
        'const { getThing } = await import(',
      );
    });
  });

  it('sends every relative import to the target and keeps the rest of the test', () => {
    const derived = deriveTest(
      handTest(
        "import { vi } from 'vitest';",
        "import { useThing } from './index';",
        "import { ThingState } from '../../../core';",
        CORE_MOCK,
        CASE,
      ),
      PLAN,
    );

    expect(derived).toContain("import { vi } from 'vitest';");
    expect(derived).toContain("import { useThing } from '/repo/copy/Thing';");
    expect(derived).toContain("import { ThingState } from '/repo/copy/Thing';");
    expect(derived).toContain(CASE);
  });

  // A port built on other packages has no native file, so a test with no mock fakes nothing
  it('is made from a test that mocks nothing when the port has no native file of its own', () => {
    const derived = deriveTest(
      handTest("import { useThing } from './index';", CASE),
      { ...PLAN, nativeFile: '' },
    );

    expect(derived).toContain("import { useThing } from '/repo/copy/Thing';");
    expect(derived).toContain(CASE);
  });

  // The libraries it builds on load native modules of their own, which a headless run has none of
  it('gets a loader over which every module answers empty, when the port has no native file', () => {
    const derived = deriveTest(
      handTest("import { useThing } from './index';", CASE),
      { ...PLAN, nativeFile: '' },
    );

    expect(derived).toContain(
      "vi.mock('expo-modules-core', async importOriginal => " +
        "(await import('/repo/oracle/native-seam.ts'))" +
        '.seamUnderModules(await importOriginal(), {}, {}));',
    );
    expect(derived).toContain("import { vi } from 'vitest';");
  });

  it('keeps the mock of the runtime that the test of such a port wrote', () => {
    const runtime = "vi.mock('expo-modules-core', () => ({ X: 1 }));";

    const derived = deriveTest(
      handTest(runtime, "import { useThing } from './index';", CASE),
      { ...PLAN, nativeFile: '' },
    );

    expect(derived.match(/vi\.mock\('expo-modules-core'/g)).toHaveLength(1);
  });

  it('is refused when a test mocks nothing and the port has a native file', () => {
    expect(() =>
      deriveTest(handTest("import { useThing } from './index';", CASE), PLAN),
    ).toThrow(/expected one mock/);
  });

  it('is made from a test that declares a decorated host component', () => {
    const host = "@Component({ selector: 'x', template: '' })\nclass Host {}";
    const derived = deriveTest(
      handTest("import { useThing } from './index';", CORE_MOCK, host),
      PLAN,
    );

    expect(derived).toContain(host);
  });

  it('imports a name the target spells its own way under the name the test uses', () => {
    const derived = deriveTest(
      handTest("import { createThing } from './create-thing';", CORE_MOCK),
      { ...PLAN, renames: { createThing: 'useThing' } },
    );

    expect(derived).toContain(
      "import { useThing as createThing } from '/repo/copy/Thing';",
    );
  });

  it('passes what the test connects a service with to `injectX`', () => {
    const source = handTest(
      "import { ThingService } from './index';",
      CORE_MOCK,
      'class Host { readonly thing = inject(ThingService)\n    .connect(IDS, wrap(MODE)); }',
    );

    const derived = deriveTest(source, { ...PLAN, hasInjectedHooks: true });

    expect(derived).toContain(
      'readonly thing = injectThing(IDS, wrap(MODE)); }',
    );
  });

  // The copy's adapter ships partly compiled, which a framework-free test never prepares for
  it('loads the Angular compiler first under the angular target, and under no other', () => {
    const source = handTest("import { useThing } from './index';", CORE_MOCK);
    const compiler = "import '@angular/compiler';\n";

    expect(
      deriveTest(source, { ...PLAN, hasInjectedHooks: true }).startsWith(
        compiler,
      ),
    ).toBe(true);
    expect(deriveTest(source, PLAN)).not.toContain(compiler);
  });

  it('calls `injectX` where our angular port connects its `XService`', () => {
    const source = handTest(
      "import { inject } from '@angular/core';",
      "import { ThingService } from './index';",
      CORE_MOCK,
      'class Host { readonly thing = inject(ThingService).connect(); }',
      'const kept = inject(Injector).get(Other).connect();',
    );

    const derived = deriveTest(source, { ...PLAN, hasInjectedHooks: true });

    expect(derived).toContain(
      "import { injectThing } from '/repo/copy/Thing';",
    );
    expect(derived).toContain('class Host { readonly thing = injectThing(); }');
    expect(derived).toContain(
      'const kept = inject(Injector).get(Other).connect();',
    );
  });

  // The service is held in a field first, and `connect` is called on that field
  it('lets a service held in a field connect through `injectX` as well', () => {
    const source = handTest(
      "import { ThingService } from './index';",
      CORE_MOCK,
      'class Host { readonly service = inject(ThingService);\n  readonly thing = this.service.connect(IDS); }',
    );

    const derived = deriveTest(source, { ...PLAN, hasInjectedHooks: true });

    expect(derived).toContain(
      'readonly service = { connect: injectThing };\n  readonly thing = this.service.connect(IDS); }',
    );
    expect(derived).not.toContain('ThingService');
  });

  // The angular port names every hook of a package `injectX`, so no package has to list its own
  it('imports a hook as `injectX` under the angular target, keeping the name the test uses', () => {
    const source = handTest(
      "import { useThing, userOf } from './index';",
      CORE_MOCK,
    );

    const derived = deriveTest(source, { ...PLAN, hasInjectedHooks: true });

    expect(derived).toContain(
      "import { injectThing as useThing, userOf } from '/repo/copy/Thing';",
    );
  });

  // The copy's file loads the runtime this mock stands for, so the factory would wait on itself
  it('leaves a file of ours the factory of a mock imports out, as the seam never calls it', () => {
    const derived = deriveTest(
      handTest(
        "import { useThing } from './index';",
        "vi.mock('../../../core', async () => {",
        "  const { pick } = await import('../../../core/pick');",
        '  return { pick, addThingListener: addListener };',
        '});',
        CASE,
      ),
      { ...PLAN, targetFiles: ['/repo/copy/Thing.ts', '/repo/copy/pick.ts'] },
    );

    expect(derived).toContain('const { pick } = await ({});');
    expect(derived).not.toContain('core/pick');
    expect(derived).toContain('addThingListener: addListener };');
    expect(derived.match(/addThingListener: addListener/g)).toHaveLength(1);
  });

  it('is refused when the hand test mocks no `core` and no native-module file', () => {
    expect(() =>
      deriveTest("import { useThing } from './index';", PLAN),
    ).toThrow(
      'expected one mock of `core` or of the native-module file, found 0',
    );
  });

  it('is refused when the hand test mocks another file of its own package', () => {
    const source = handTest(
      "import { useThing } from './index';",
      CORE_MOCK,
      "vi.mock('./helper', () => ({}));",
    );

    expect(() => deriveTest(source, PLAN)).toThrow(
      'no rule for a mock of ./helper',
    );
  });

  // Our svelte tests compile a rune of ours by path, the copy's runes compile on import
  it('re-exports the target where a hand svelte test compiles our rune', () => {
    const source = handTest(
      CORE_MOCK,
      'const source = readFileSync(',
      "  join(__dirname, 'use-thing.svelte.ts'),",
      "  'utf-8',",
      ');',
      "writeFileSync(OUT, compileSvelteModuleFile(source, 'use-thing.svelte.ts'));",
    );

    const derived = deriveTest(source, { ...PLAN, hasCompiledRunes: true });

    expect(derived).toContain("const source = '';");
    expect(derived).toContain(
      `writeFileSync(OUT, "export * from '/repo/copy/Thing';");`,
    );
  });

  // The probe component is a template string the test compiles, and it imports our rune by path
  it('sends the rune a compiled probe component imports to the target', () => {
    const source = handTest(
      CORE_MOCK,
      'const PROBE = `<script lang="ts">',
      "  import { useThing } from './use-thing.svelte';",
      '  const thing = useThing();',
      '</script>`;',
    );

    const derived = deriveTest(source, { ...PLAN, hasCompiledRunes: true });

    expect(derived).toContain("import { useThing } from '/repo/copy/Thing';");
    expect(derived).not.toContain('use-thing.svelte');
  });

  // A helper that compiles for the hand test is the test's own, like a fixture
  it('points a test helper at its own file, not at the target', () => {
    const source = handTest(
      "import { createHarness } from './compile.test-helper';",
      "import { useThing } from './index';",
      CORE_MOCK,
    );

    const derived = deriveTest(source, {
      ...PLAN,
      sourceDir: '/repo/hand/svelte',
    });

    expect(derived).toContain(
      "import { createHarness } from '/repo/hand/svelte/compile.test-helper';",
    );
  });

  it('points a fixture of the test at its own file, not at the target', () => {
    const source = handTest(
      "import { cases } from '../thing.fixture';",
      "import { useThing } from './index';",
      CORE_MOCK,
    );

    const derived = deriveTest(source, {
      ...PLAN,
      sourceDir: '/repo/scenarios/react',
    });

    expect(derived).toContain(
      "import { cases } from '/repo/scenarios/thing.fixture';",
    );
    expect(derived).toContain("import { useThing } from '/repo/copy/Thing';");
  });

  // One scenario serves every target, so each run mounts it with its own framework
  it("puts the target's own mount where a scenario asks for `mount-target`", () => {
    const source = handTest(
      "import { mountTarget } from '../../shared/mount-target.fixture';",
      "import { useThing } from './index';",
      CORE_MOCK,
    );

    const derived = deriveTest(source, {
      ...PLAN,
      mountModule: '/repo/shared/mount-vue.fixture',
    });

    expect(derived).toContain(
      "import { mountTarget } from '/repo/shared/mount-vue.fixture';",
    );
  });

  it("puts the target's own component mount where a scenario asks for `mount-component-target`", () => {
    const source = handTest(
      "import { mountComponentTarget } from '../../shared/mount-component-target.fixture';",
      "import { Thing } from './index';",
      CORE_MOCK,
    );

    const derived = deriveTest(source, {
      ...PLAN,
      componentMountModule: '/repo/shared/mount-component-vue.fixture',
    });

    expect(derived).toContain(
      "import { mountComponentTarget } from '/repo/shared/mount-component-vue.fixture';",
    );
  });

  it('keeps a Svelte component of a fixture at its own file too', () => {
    const source = handTest(
      "import Probe from './probe.fixture.svelte';",
      "import { useThing } from './index';",
      CORE_MOCK,
    );

    const derived = deriveTest(source, PLAN);

    expect(derived).toContain(
      "import Probe from '/repo/hand/probe.fixture.svelte';",
    );
  });

  it('is refused when a fixture is all the test imports of its own', () => {
    const source = handTest(
      "import { cases } from './thing.fixture';",
      CORE_MOCK,
    );

    expect(() => deriveTest(source, PLAN)).toThrow(
      'the test imports nothing to retarget',
    );
  });

  it('leaves a read of any other file as the hand test wrote it', () => {
    const read =
      "const text = readFileSync(join(__dirname, 'a.json'), 'utf-8');";
    const source = handTest(
      "import { useThing } from './index';",
      CORE_MOCK,
      read,
    );

    const derived = deriveTest(source, { ...PLAN, hasCompiledRunes: true });

    expect(derived).toContain(read);
  });

  describe('a file of ours that the target has under its own spelling', () => {
    const plan = {
      ...PLAN,
      targetFiles: [
        '/repo/copy/AssetUris.ts',
        '/repo/copy/Asset.fx.ts',
        '/repo/copy/index.ts',
      ],
    };

    it('is imported from that file, not from the entry, and needs no mock', () => {
      const source = handTest(
        "import { getFilename } from './asset-uris';",
        "await import('./asset-fx');",
      );

      const derived = deriveTest(source, plan);

      expect(derived).toContain(
        "import { getFilename } from '/repo/copy/AssetUris';",
      );
      expect(derived).toContain("await import('/repo/copy/Asset.fx');");
    });

    it('is mocked where it is, with the factory the hand test wrote', () => {
      const source = handTest(
        "await import('./asset-fx');",
        "vi.mock('./asset-uris', () => ({ getFilename: FAKE }));",
      );

      const derived = deriveTest(source, plan);

      expect(derived).toContain(
        "vi.mock('/repo/copy/AssetUris', () => ({ getFilename: FAKE }));",
      );
    });

    it('moves a mock a case sets up for itself with `vi.doMock` too', () => {
      const source = handTest(
        "await import('./asset-fx');",
        "vi.doMock('./asset-uris', () => ({ getFilename: FAKE }));",
      );

      const derived = deriveTest(source, plan);

      expect(derived).toContain(
        "vi.doMock('/repo/copy/AssetUris', () => ({ getFilename: FAKE }));",
      );
    });

    it('is found behind the name of the unit it types, as `types` for `Thing.types`', () => {
      const typed = {
        ...plan,
        targetFiles: ['/repo/copy/Thing.types.ts', '/repo/copy/utils.ts'],
      };
      const source = handTest(
        "import { Kind } from './types';",
        "import { map } from './utils';",
      );

      expect(deriveTest(source, typed)).toContain(
        "import { Kind } from '/repo/copy/Thing.types';",
      );
    });

    it('is found behind a svelte rune file, `Thing.runes.svelte` for `Thing`', () => {
      const runes = {
        ...plan,
        targetFiles: [
          '/repo/copy/Thing.runes.svelte.ts',
          '/repo/copy/utils.ts',
        ],
      };

      expect(deriveTest("import { Kind } from './Thing';", runes)).toContain(
        "import { Kind } from '/repo/copy/Thing.runes.svelte';",
      );
    });

    it('is not guessed where two files end that way', () => {
      const typed = {
        ...plan,
        targetFiles: ['/repo/copy/A.types.ts', '/repo/copy/B.types.ts'],
      };

      expect(() =>
        deriveTest("import { Kind } from './types';", typed),
      ).toThrow('found 0');
    });

    it('leaves `index` to the entry, which still needs the mock of the native module', () => {
      expect(() =>
        deriveTest("import { useThing } from './index';", plan),
      ).toThrow(
        'expected one mock of `core` or of the native-module file, found 0',
      );
    });
  });

  // `expo-asset` calls its module through functions of its own, which a copy has to run too
  describe('a native file that wraps its module in functions', () => {
    const plan = { ...PLAN, wrappedModule: 'ExpoThing' };
    const NATIVE_MOCK =
      "vi.mock('./native-module', () => ({ expoThing: FAKE }));";
    const LOADER_MOCK =
      "vi.mock('expo-modules-core', () => ({ requireNativeModule: ASKED }));";
    const IMPORT = "await import('./thing');";

    it('keeps that file, and puts the fake under the loader of the runtime', () => {
      const derived = deriveTest(handTest(NATIVE_MOCK, IMPORT), plan);

      expect(derived).toContain(
        "vi.mock('expo-modules-core', async importOriginal => " +
          "(await import('/repo/oracle/native-seam.ts'))" +
          ".seamUnderLoader(await importOriginal(), 'ExpoThing', (() => ({ expoThing: FAKE }))()));",
      );
      expect(derived).not.toContain("vi.mock('/repo/copy/ExpoThing'");
    });

    // A hook's hand test mocks `core`, and upstream's listeners are wrappers it defines itself
    it('puts the seam of a `core` mock under the loader as well', () => {
      const derived = deriveTest(
        handTest("import { useThing } from './index';", CORE_MOCK, CASE),
        plan,
      );

      expect(derived).toContain(
        "'ExpoThing', (await import('/repo/oracle/native-seam.ts')).seamFromCoreMock(",
      );
      expect(derived).not.toContain("vi.mock('/repo/copy/ExpoThing'");
      expect(derived.match(/vi\.mock\(/g)).toHaveLength(1);
    });

    it('folds in the mock of the runtime the hand test wrote, on either side of it', () => {
      for (const mocks of [
        [LOADER_MOCK, NATIVE_MOCK],
        [NATIVE_MOCK, LOADER_MOCK],
      ]) {
        const derived = deriveTest(handTest(...mocks, IMPORT), plan);

        expect(derived).toContain(
          'seamUnderLoader({ ...(await importOriginal()), ...(await (() => ({ requireNativeModule: ASKED }))()) }, ',
        );
        expect(derived.match(/vi\.mock\(/g)).toHaveLength(1);
      }
    });
  });

  // A pure test of `expo-notifications` mocks nothing, and its entry still loads a dozen modules
  describe('a hand test with no mock, on a package of several native modules', () => {
    const plan = {
      ...PLAN,
      moduleNames: { expoLoader: 'ExpoLoader', expoUtils: 'ExpoUtils' },
    };
    const PURE = "import { pureThing } from './index';";

    it('gets a loader over which every module the port loads answers empty', () => {
      const derived = deriveTest(handTest(PURE, CASE), plan);

      expect(derived).toContain(
        "vi.mock('expo-modules-core', async importOriginal => " +
          "(await import('/repo/oracle/native-seam.ts'))" +
          '.seamUnderModules(await importOriginal(), ' +
          '{"expoLoader":"ExpoLoader","expoUtils":"ExpoUtils"}, {}));',
      );
    });

    // The real `react-native` does not load headless, and the library pulls it in
    it('takes what `react-native` ships from the module the plan names', () => {
      const named = { ...plan, platformModule: '@symbiote-native/react' };

      const derived = deriveTest(handTest(PURE, CASE), named);

      expect(derived).toContain(
        "vi.mock('react-native', async () => ({ ...(await import('@symbiote-native/react')) }));",
      );
    });

    it('imports `vi` where the test does not', () => {
      const derived = deriveTest(handTest(PURE, CASE), plan);

      expect(derived).toContain("import { vi } from 'vitest';");
    });

    it('keeps the `vi` the test imports', () => {
      const own = "import { describe, it, vi } from 'vitest';";

      const derived = deriveTest(handTest(own, PURE, CASE), plan);

      expect(derived.match(/from 'vitest'/g)).toHaveLength(1);
    });

    it('is refused as before when the package has a single module', () => {
      expect(() => deriveTest(handTest(PURE, CASE), PLAN)).toThrow(
        'expected one mock of `core` or of the native-module file, found 0',
      );
    });
  });

  // `expo-font` loads two modules in two files, and one hand test fakes one of them
  describe('a hand mock of one of several native modules', () => {
    const plan = {
      ...PLAN,
      moduleNames: { expoLoader: 'ExpoLoader', expoUtils: 'ExpoUtils' },
    };
    const MOCK = "vi.mock('./native-modules', () => ({ expoUtils: FAKE }));";
    const IMPORT = "await import('./thing');";

    it('goes under the loader of the runtime, each export standing for its module', () => {
      const derived = deriveTest(handTest(MOCK, IMPORT), plan);

      expect(derived).toContain(
        "vi.mock('expo-modules-core', async importOriginal => " +
          "(await import('/repo/oracle/native-seam.ts'))" +
          '.seamUnderModules(await importOriginal(), ' +
          '{"expoLoader":"ExpoLoader","expoUtils":"ExpoUtils"}, (() => ({ expoUtils: FAKE }))()));',
      );
      expect(derived).not.toContain("vi.mock('/repo/copy/ExpoThing'");
    });

    it('folds in the mock of the runtime the hand test wrote', () => {
      const runtime =
        "vi.mock('expo-modules-core', () => ({ requireNativeModule: ASKED }));";

      const derived = deriveTest(handTest(runtime, MOCK, IMPORT), plan);

      expect(derived).toContain(
        'seamUnderModules({ ...(await importOriginal()), ...(await (() => ({ requireNativeModule: ASKED }))()) }, ' +
          '{"expoLoader":"ExpoLoader","expoUtils":"ExpoUtils"}, ',
      );
      expect(derived.match(/vi\.mock\(/g)).toHaveLength(1);
    });

    it('is the one file mock when the package has a single module', () => {
      const single = { ...PLAN, moduleNames: { expoLoader: 'ExpoLoader' } };

      const derived = deriveTest(handTest(MOCK, IMPORT), single);

      expect(derived).toContain("vi.mock('/repo/copy/ExpoThing'");
    });
  });

  // A hook test of `expo-notifications` mocks our `core`, and upstream's modules answer for it
  describe('a `core` mock on a package of several native modules', () => {
    const plan = {
      ...PLAN,
      moduleNames: { expoLoader: 'ExpoLoader', expoUtils: 'ExpoUtils' },
    };

    it('goes under the loader of the runtime, standing for every module', () => {
      const derived = deriveTest(
        handTest("import { useThing } from './index';", CORE_MOCK, CASE),
        plan,
      );

      expect(derived).toContain(
        "vi.mock('expo-modules-core', async importOriginal => " +
          "(await import('/repo/oracle/native-seam.ts'))" +
          '.seamUnderModules(await importOriginal(), ' +
          '{"expoLoader":"ExpoLoader","expoUtils":"ExpoUtils"}, ' +
          "(await import('/repo/oracle/native-seam.ts')).seamOfEveryModule(" +
          "(await import('/repo/oracle/native-seam.ts')).seamFromCoreMock(",
      );
      expect(derived).not.toContain("vi.mock('/repo/copy/ExpoThing'");
    });
  });

  // The `useAssets` tests mock `core` for `Asset` alone, which upstream keeps in a file of its own
  describe('a `core` mock of a unit the hook leans on', () => {
    const plan = {
      ...PLAN,
      declaredIn: {
        useThing: '/repo/copy/ThingHooks',
        Thing: '/repo/copy/Thing.unit',
      },
    };
    const UNIT_MOCK = "vi.mock('../../../core', () => ({ Thing: FAKE }));";
    const HOOK_IMPORT = "import { useThing } from './index';";

    it('mocks that file as written, and takes the hook from the file that declares it', () => {
      const derived = deriveTest(handTest(HOOK_IMPORT, UNIT_MOCK), plan);

      expect(derived).toContain(
        "import { useThing } from '/repo/copy/ThingHooks';",
      );
      expect(derived).toContain(
        "vi.mock('/repo/copy/Thing.unit', () => ({ Thing: FAKE }));",
      );
    });

    it('stays the seam when one file declares the mocked names and the hook', () => {
      const together = {
        useThing: '/repo/copy/Thing.unit',
        Thing: '/repo/copy/Thing.unit',
      };

      const derived = deriveTest(handTest(HOOK_IMPORT, UNIT_MOCK), {
        ...plan,
        declaredIn: together,
      });

      expect(derived).toContain('seamFromCoreMock(');
    });

    it('stays the seam when upstream declares no such name, as for a listener of ours', () => {
      const derived = deriveTest(handTest(HOOK_IMPORT, CORE_MOCK), plan);

      expect(derived).toContain('seamFromCoreMock(');
    });

    // The seam is what stands between the entry and the native module it loads
    it('stays the seam when the test also loads the entry while it runs', () => {
      const dynamic = "const loaded = await import('./index');";

      const derived = deriveTest(
        handTest(HOOK_IMPORT, dynamic, UNIT_MOCK),
        plan,
      );

      expect(derived).toContain('seamFromCoreMock(');
    });

    it('compiles a rune to the file declaring what the probe takes from it', () => {
      const source = handTest(
        UNIT_MOCK,
        "writeFileSync(OUT, compileSvelteModuleFile(source, 'use-thing.svelte.ts'));",
        'const probe = `<script lang="ts">',
        "  import { useThing } from './.compiled-use-thing.svelte.mjs';",
        '</script>`;',
      );

      const derived = deriveTest(source, { ...plan, hasCompiledRunes: true });

      expect(derived).toContain(
        `writeFileSync(OUT, "export * from '/repo/copy/ThingHooks';");`,
      );
      expect(derived).toContain(
        "vi.mock('/repo/copy/Thing.unit', () => ({ Thing: FAKE }));",
      );
    });
  });

  // A port takes what `react-native` ships from its adapter, so one mock has to cover both
  describe('a mock of `react-native` itself', () => {
    const RN_MOCK = "vi.mock('react-native', () => ({ PixelRatio: FAKE }));";
    const source = handTest(
      "import { useThing } from './index';",
      CORE_MOCK,
      RN_MOCK,
    );

    it('is laid over the adapter too, which keeps every name the factory leaves out', () => {
      const derived = deriveTest(source, {
        ...PLAN,
        adapterModule: '@symbiote-native/vue',
      });

      expect(derived).toContain(RN_MOCK);
      expect(derived).toContain(
        "vi.mock('@symbiote-native/vue', async importOriginal => " +
          '({ ...(await importOriginal()), ...(await (() => ({ PixelRatio: FAKE }))()) }));',
      );
    });

    it('is laid over the adapter when a case sets it up with `vi.doMock`', () => {
      const own = handTest(
        "await import('./index');",
        CORE_MOCK,
        RN_MOCK.replace('mock', 'doMock'),
      );

      const derived = deriveTest(own, {
        ...PLAN,
        adapterModule: '@symbiote-native/vue',
      });

      expect(derived).toContain(
        "vi.doMock('@symbiote-native/vue', async importOriginal => ",
      );
    });

    it('stays as it is for upstream, which imports `react-native`', () => {
      expect(deriveTest(source, PLAN)).not.toContain('@symbiote-native');
    });

    // The hand `Platform` stands for a phone's, and upstream calls its `select`
    describe('that fakes the `Platform`', () => {
      const FACTORY = "() => ({ Platform: { OS: 'ios' } })";
      const WRAPPED =
        "async () => (await import('/repo/oracle/native-seam.ts')).completePlatform(await (() => ({ Platform: { OS: 'ios' } }))())";
      const own = handTest(
        "import { useThing } from './index';",
        CORE_MOCK,
        `vi.mock('react-native', ${FACTORY});`,
      );

      it('is completed with a `select` for upstream', () => {
        expect(deriveTest(own, PLAN)).toContain(
          `vi.mock('react-native', ${WRAPPED});`,
        );
      });

      // A test that switches `OS` between cases writes `Platform` as a getter
      it('is completed when the test writes it as a getter', () => {
        const getter = "() => ({ get Platform() { return { OS: 'ios' }; } })";
        const switching = handTest(
          "import { useThing } from './index';",
          CORE_MOCK,
          `vi.mock('react-native', ${getter});`,
        );

        expect(deriveTest(switching, PLAN)).toContain(
          "completePlatform(await (() => ({ get Platform() { return { OS: 'ios' }; } }))())",
        );
      });

      it('is completed in both mocks of a port', () => {
        const derived = deriveTest(own, {
          ...PLAN,
          adapterModule: '@symbiote-native/vue',
        });

        expect(derived).toContain(`vi.mock('react-native', ${WRAPPED});`);
        expect(derived).toContain(`...(await (${WRAPPED})()) }));`);
      });
    });
  });

  // Our engine ships what `react-native` does, so upstream reads that fake from `react-native`
  describe('a mock of our engine that fakes some of it', () => {
    const FACTORY = '() => ({ Appearance: FAKE })';
    const source = handTest(
      "import { useThing } from './index';",
      CORE_MOCK,
      `vi.mock('@symbiote-native/engine', ${FACTORY});`,
    );

    it('is the mock of `react-native` for upstream', () => {
      const derived = deriveTest(source, PLAN);

      expect(derived).toContain(
        `vi.mock('react-native', async () => ({ ...(await (${FACTORY})()) }));`,
      );
      expect(derived).not.toContain('@symbiote-native/engine');
    });

    it('keeps what the module the run names ships for upstream, under the fake', () => {
      const plan = { ...PLAN, platformModule: '@symbiote-native/react' };

      expect(deriveTest(source, plan)).toContain(
        "vi.mock('react-native', async () => ({ ...(await import('@symbiote-native/react')), " +
          `...(await (${FACTORY})()) }));`,
      );
    });

    it('is laid over the real engine for a port, which keeps the names the adapter reads', () => {
      const plan = { ...PLAN, adapterModule: '@symbiote-native/vue' };

      expect(deriveTest(source, plan)).toContain(
        "vi.mock('@symbiote-native/engine', async importOriginal => " +
          `({ ...(await importOriginal()), ...(await (${FACTORY})()) }));`,
      );
    });
  });

  // Upstream takes more from the library than our core, so a hand fake only adds to it
  describe('a mock of `expo-modules-core` that fakes some of it', () => {
    const FACTORY = '() => ({ Other: FAKE })';
    const source = handTest(
      "import { useThing } from './index';",
      CORE_MOCK,
      `vi.mock('expo-modules-core', ${FACTORY});`,
    );

    it('is laid over what the library really gives, so the rest of it stays', () => {
      expect(deriveTest(source, PLAN)).toContain(
        "vi.mock('expo-modules-core', async importOriginal => " +
          `({ ...(await importOriginal()), ...(await (${FACTORY})()) }));`,
      );
    });
  });

  // Our core reads `Platform` from the library, upstream and its copy from `react-native`
  describe('a `Platform` the hand test fakes in `expo-modules-core`', () => {
    const FACTORY = '() => ({ Platform: FAKE })';
    const FAKED = `Platform: (await (${FACTORY})()).Platform`;
    const mocking = (...mocks: string[]): string =>
      handTest("import { useThing } from './index';", CORE_MOCK, ...mocks);
    const source = mocking(`vi.mock('expo-modules-core', ${FACTORY});`);

    it('stands for the one of `react-native` for upstream, and for nothing else of it', () => {
      expect(deriveTest(source, PLAN)).toContain(
        `vi.mock('react-native', async () => ({ ${FAKED} }));`,
      );
    });

    it('is laid over the adapter for a port, which keeps the rest of it', () => {
      const plan = { ...PLAN, adapterModule: '@symbiote-native/vue' };

      const derived = deriveTest(source, plan);

      expect(derived).toContain(
        "vi.mock('@symbiote-native/vue', async importOriginal => " +
          `({ ...(await importOriginal()), ${FAKED} }));`,
      );
      expect(derived).not.toContain("vi.mock('react-native'");
    });

    it('adds no mock when the hand fake of the library has no `Platform`', () => {
      const own = mocking("vi.mock('expo-modules-core', () => ({ A: B }));");

      expect(deriveTest(own, PLAN)).not.toContain("vi.mock('react-native'");
    });

    it('yields to a mock of `react-native` the hand test wrote itself', () => {
      const own = mocking(
        `vi.mock('expo-modules-core', ${FACTORY});`,
        "vi.mock('react-native', () => ({ PixelRatio: C }));",
      );

      const derived = deriveTest(own, PLAN);

      expect(derived.split("vi.mock('react-native'")).toHaveLength(2);
    });

    // Upstream reads `Appearance` and its hooks from `react-native` too, which the adapter ships
    it('comes from the module the run names, with all it ships, when the hand test fakes none', () => {
      const plan = { ...PLAN, platformModule: '@symbiote-native/react' };

      expect(deriveTest(mocking(), plan)).toContain(
        "vi.mock('react-native', async () => " +
          "({ ...(await import('@symbiote-native/react')) }));",
      );
    });
  });

  describe('a name our entry exports and upstream declares in a file beside it', () => {
    const PLAN_WITH_STRAY = {
      ...PLAN,
      strayHomes: { ThingKind: '/repo/copy/Thing.types' },
    };

    it('is imported from that file, and the rest of the import still goes to the entry', () => {
      const derived = deriveTest(
        handTest(
          "import { useThing, ThingKind, type IThing } from './index';",
          CORE_MOCK,
          CASE,
        ),
        PLAN_WITH_STRAY,
      );

      expect(derived).toContain(
        "import { useThing, type IThing } from '/repo/copy/Thing';",
      );
      expect(derived).toContain(
        "import { ThingKind } from '/repo/copy/Thing.types';",
      );
    });

    // Every name of the import moves out, and a trailing comma must not stay behind as `{ , }`
    it('leaves no empty import when every name of a multi-line import moves out', () => {
      const derived = deriveTest(
        handTest(
          "import {\n  ThingKind,\n  OtherKind,\n} from './index';",
          CORE_MOCK,
          CASE,
        ),
        { ...PLAN, strayHomes: { ThingKind: '/a/T', OtherKind: '/a/O' } },
      );

      expect(derived).not.toMatch(/\{\s*,\s*\}/);
      expect(derived).toContain("import { ThingKind } from '/a/T';");
      expect(derived).toContain("import { OtherKind } from '/a/O';");
    });

    // An empty import of the entry would still load it, and the native modules with it
    it('keeps the entry out of a test whose every name lives beside it', () => {
      const derived = deriveTest(
        handTest("import { ThingKind } from './index';", CASE),
        PLAN_WITH_STRAY,
      );

      expect(derived).toContain(
        "import { ThingKind } from '/repo/copy/Thing.types';",
      );
      expect(derived).not.toContain("'/repo/copy/Thing'");
    });

    it('sends a dynamic import to that file when every name it takes lives there', () => {
      const derived = deriveTest(
        handTest(
          "const { ThingKind, OtherKind } = await import('./native-module');",
          "import { useThing } from './index';",
          CORE_MOCK,
          CASE,
        ),
        { ...PLAN, strayHomes: { ThingKind: '/a/T', OtherKind: '/a/T' } },
      );

      expect(derived).toContain("await import('/a/T')");
    });

    // `parseTrigger` is upstream's helper, and the hand test takes it with names of the entry
    it('splits a dynamic import into the entry and the file of the names that live beside it', () => {
      const derived = deriveTest(
        handTest(
          "const { getThing, ThingKind } = await import('./thing');",
          "import { useThing } from './index';",
          CORE_MOCK,
          CASE,
        ),
        PLAN_WITH_STRAY,
      );

      expect(derived).toContain(
        "const { getThing } = await import('/repo/copy/Thing');\n" +
          "const { ThingKind } = await import('/repo/copy/Thing.types');",
      );
    });

    it('keeps a dynamic import on the entry when its names live in different files', () => {
      const derived = deriveTest(
        handTest(
          "const { ThingKind, OtherKind } = await import('./native-module');",
          "import { useThing } from './index';",
          CORE_MOCK,
          CASE,
        ),
        { ...PLAN, strayHomes: { ThingKind: '/a/T', OtherKind: '/a/O' } },
      );

      expect(derived).toContain("await import('/repo/copy/Thing')");
    });

    it('keeps its local name when the hand test renames it', () => {
      const derived = deriveTest(
        handTest(
          "import { useThing, ThingKind as Kind } from './index';",
          CORE_MOCK,
          CASE,
        ),
        PLAN_WITH_STRAY,
      );

      expect(derived).toContain(
        "import { ThingKind as Kind } from '/repo/copy/Thing.types';",
      );
    });

    it('is left alone when the hand test imports it as a type', () => {
      const derived = deriveTest(
        handTest(
          "import { useThing, type ThingKind } from './index';",
          CORE_MOCK,
          CASE,
        ),
        PLAN_WITH_STRAY,
      );

      expect(derived).not.toContain('Thing.types');
    });
  });

  describe('a unit of ours spelled like the native file of the target', () => {
    const plan = {
      ...PLAN,
      nativeFile: '/repo/copy/ThingModule',
      targetFiles: ['/repo/copy/ThingModule.ts', '/repo/copy/Thing.ts'],
    };
    const source = handTest(
      "vi.mock('./native-module', () => ({ expoThing: FAKE }));",
      "const { getThing } = await import('./thing-module');",
    );

    it('goes to the entry, as the native file stands for the seam', () => {
      const derived = deriveTest(source, plan);

      expect(derived).toContain("await import('/repo/copy/Thing')");
      expect(derived).not.toContain("import('/repo/copy/ThingModule')");
    });
  });

  describe('a mock of a package of ours that upstream has under another name', () => {
    const SIBLING_MOCK = [
      "vi.mock('@symbiote-native/asset', () => ({ Asset: FAKE }));",
      "const { Thing } = await import('@symbiote-native/asset');",
      "vi.mock('./native-module', () => ({ expoThing: FAKE }));",
      "const { getThing } = await import('./thing');",
    ];

    it('goes to the upstream package, as upstream imports it', () => {
      const derived = deriveTest(handTest(...SIBLING_MOCK), {
        ...PLAN,
        siblings: { '@symbiote-native/asset': 'expo-asset' },
      });

      expect(derived).toContain("vi.mock('expo-asset', ");
      expect(derived).toContain("await import('expo-asset')");
      expect(derived).not.toContain('@symbiote-native/asset');
    });

    it('stays as it is for a copy, which imports our package', () => {
      const derived = deriveTest(handTest(...SIBLING_MOCK), PLAN);

      expect(derived).toContain("vi.mock('@symbiote-native/asset', ");
      expect(derived).not.toContain('expo-asset');
    });
  });

  it('is refused when the hand test imports nothing of its own package', () => {
    expect(() => deriveTest(CORE_MOCK, PLAN)).toThrow(
      'the test imports nothing to retarget',
    );
  });
});
