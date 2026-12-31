// Which file of upstream loads the native module the oracle puts its fake under
import { describe, expect, it } from 'vitest';
import {
  bareLoaders,
  exportedModules,
  nativeLoader,
  nativeUnitPath,
  ownLoaderOf,
} from './native-loader';

const OWN_LOADER = [
  "import { requireNativeModule } from 'expo-modules-core';",
  "export const expoThing = requireNativeModule<IThing>('ExpoThing');",
].join('\n');

const upstream = (files: Record<string, string>) => Object.entries(files);

describe('the file of upstream that loads the native module', () => {
  it('is the one file that asks the runtime for a module', () => {
    const files = upstream({
      'ExpoThing.ts': "export default requireNativeModule('ExpoThing');",
      'Thing.ts': 'export const thing = 1;',
    });

    expect(nativeLoader(files, OWN_LOADER)).toBe('ExpoThing.ts');
  });

  // `expo-asset` also asks for `ExpoGo`, to learn which app it runs in
  it('is the one asking for the module our port loads, when several files ask', () => {
    const files = upstream({
      'ExpoThing.ts': "const Thing = requireNativeModule('ExpoThing');",
      'PlatformUtils.ts': "return requireNativeModule('ExpoGo');",
    });

    expect(nativeLoader(files, OWN_LOADER)).toBe('ExpoThing.ts');
  });

  it('is found by a module name our port keeps in a constant', () => {
    const named = [
      "const EXPO_THING_MODULE = 'ExpoThing';",
      'export const expoThing = requireNativeModule<IThing>(',
      '  EXPO_THING_MODULE,',
      ');',
    ].join('\n');
    const files = upstream({
      'ExpoThing.ts': "const Thing = requireNativeModule('ExpoThing');",
      'ExpoThingNext.ts': "requireNativeModule('ExpoThingNext');",
    });

    expect(nativeLoader(files, named)).toBe('ExpoThing.ts');
  });

  // A TurboModule is asked for by `TurboModuleRegistry.getEnforcing`, and our port by the engine's
  it('is the one asking for the TurboModule our port loads under a constant', () => {
    const own = [
      "import { getEnforcingNativeModule } from '@symbiote-native/engine';",
      "const THING_MODULE = 'RNThing';",
      'export const load = () => getEnforcingNativeModule<IThing>(THING_MODULE);',
    ].join('\n');
    const files = upstream({
      'specs/NativeRNThing.ts':
        'export default TurboModuleRegistry.getEnforcing<Spec>("RNThing");',
      'index.ts': "import Native from './specs/NativeRNThing';",
    });

    expect(nativeLoader(files, own)).toBe('specs/NativeRNThing.ts');
  });

  it('is refused when two files ask for the module our port loads', () => {
    const files = upstream({
      'One.ts': "requireNativeModule('ExpoThing');",
      'Two.ts': "requireNativeModule('ExpoThing');",
    });

    expect(() => nativeLoader(files, OWN_LOADER)).toThrow(
      'expected one file to load the native module, found: One.ts, Two.ts',
    );
  });

  it('is refused when no file asks the runtime for a module', () => {
    const files = upstream({ 'Thing.ts': 'export const thing = 1;' });

    expect(() => nativeLoader(files, OWN_LOADER)).toThrow(
      'expected one file to load the native module, found: ',
    );
  });
});

// A surface our port does not have still loads its module, and a headless run has none
describe('the files of upstream that only load another native module', () => {
  const files = upstream({
    'ExpoThing.ts': "export default requireNativeModule('ExpoThing');",
    'legacy/ExpoThing.ts': [
      "import { requireNativeModule } from 'expo-modules-core';",
      '',
      "export default requireNativeModule('ExpoLegacyThing');",
    ].join('\n'),
    'PlatformUtils.ts': [
      'export function inExpoGo() {',
      "  return requireNativeModule('ExpoGo') != null;",
      '}',
    ].join('\n'),
  });

  it('are the files that do nothing else, beside the one that is mocked', () => {
    expect(bareLoaders(files, 'ExpoThing.ts')).toEqual(['legacy/ExpoThing.ts']);
  });

  it('leave out a file that has code of its own around the load', () => {
    expect(bareLoaders(files, 'ExpoThing.ts')).not.toContain(
      'PlatformUtils.ts',
    );
  });

  it('leave out a module our port loads too, which the oracle serves', () => {
    expect(bareLoaders(files, 'ExpoThing.ts', ['ExpoLegacyThing'])).toEqual([]);
  });
});

describe('the loader of our own hand port that the oracle reads', () => {
  const STUB = 'export const expoThing = {};';

  it('is a `native-module` file', () => {
    const files = upstream({
      'core/native-module.ts': OWN_LOADER,
      'core/thing.ts': 'export const thing = 1;',
    });

    expect(ownLoaderOf(files)).toBe(OWN_LOADER);
  });

  it('may be named in the plural', () => {
    const files = upstream({ 'core/native-modules.ts': OWN_LOADER });

    expect(ownLoaderOf(files)).toBe(OWN_LOADER);
  });

  // The base file of such a folder is an empty stub, the platform file asks the runtime
  it('is the file of a `native-module` folder that asks the runtime for the module', () => {
    const files = upstream({
      'core/native-module/index.ts': STUB,
      'core/native-module/index.android.ts': OWN_LOADER,
      'core/native-module/shared.ts': 'export type IThing = {};',
    });

    expect(ownLoaderOf(files)).toBe(OWN_LOADER);
  });

  it('is reported when no such file asks the runtime for a module', () => {
    const files = upstream({ 'core/native-module.ts': STUB });

    expect(() => ownLoaderOf(files)).toThrow(/no native-module file/);
  });

  // A package built on other packages has no module of its own to fake
  it('is none for a port with no `native-module` file at all', () => {
    const files = upstream({ 'core/thing.ts': 'export const thing = 1;' });

    expect(ownLoaderOf(files)).toBeUndefined();
  });
});

describe('the native modules our hand port loads', () => {
  const TWO_MODULES = [
    "const LOADER_NAME = 'ExpoLoader';",
    'export const expoLoader = requireNativeModule<ILoader>(LOADER_NAME);',
    'export const expoUtils =',
    "  requireOptionalNativeModule<IUtils>('ExpoUtils');",
  ].join('\n');

  it('are named by the export that holds each, as written or through a constant', () => {
    expect(exportedModules(TWO_MODULES)).toEqual({
      expoLoader: 'ExpoLoader',
      expoUtils: 'ExpoUtils',
    });
  });

  // `expo-notifications` loads its channel manager on Android, and answers a stub elsewhere
  it('are found under a platform branch, typed or not', () => {
    const branched = [
      'export const channelManager: IChannels =',
      "  Platform.OS === 'android'",
      "    ? requireNativeModule<IChannels>('ExpoChannels')",
      "    : (requireOptionalNativeModule<IChannels>('ExpoChannels') ?? {});",
      "export const plain = requireNativeModule<IPlain>('ExpoPlain');",
    ].join('\n');

    expect(exportedModules(branched)).toEqual({
      channelManager: 'ExpoChannels',
      plain: 'ExpoPlain',
    });
  });

  it('are none where the file wraps its module in functions', () => {
    const wrapped =
      "export function ping() { return requireNativeModule('X'); }";

    expect(exportedModules(wrapped)).toEqual({});
  });
});

describe('the path the oracle mocks for the native file in the upstream copy', () => {
  it('has no extension', () => {
    expect(nativeUnitPath('/copy', 'ExpoThing.ts')).toBe('/copy/ExpoThing');
  });

  // The copy has `X.native` in the place of `X`, as a phone's bundle has it
  it('is the file that takes the place of a `.native` one', () => {
    expect(nativeUnitPath('/copy', 'sub/ExpoThing.native.ts')).toBe(
      '/copy/sub/ExpoThing',
    );
  });
});
