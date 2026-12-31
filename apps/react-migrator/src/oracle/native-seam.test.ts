// The one fake that stands where upstream loads its native module, for upstream and for a copy
import { describe, expect, it, vi } from 'vitest';
import {
  completePlatform,
  listenerEventsOf,
  seamFromCoreMock,
  seamFromModuleMock,
  seamOfEveryModule,
  seamUnderLoader,
  seamUnderModules,
} from './native-seam';

const UPSTREAM = [
  "import Native from './Native';",
  'export function addLevelListener(listener: (value: number) => void) {',
  "  return Native.addListener('Lib.levelDidChange', listener);",
  '}',
  'export async function getLevelAsync() {',
  '  return Native.getLevelAsync();',
  '}',
].join('\n');

describe('listener events', () => {
  it('are read off what upstream passes to `addListener`', () => {
    expect(listenerEventsOf(UPSTREAM)).toEqual({
      addLevelListener: 'Lib.levelDidChange',
    });
  });

  it('are read through a module constant that holds the event name', () => {
    const code = [
      "const STATE_EVENT = 'onStateChanged';",
      'export function addStateListener(listener: () => void) {',
      '  return Native.addListener(STATE_EVENT, listener);',
      '}',
    ].join('\n');

    expect(listenerEventsOf(code)).toEqual({
      addStateListener: 'onStateChanged',
    });
  });
});

describe('seam over a mock of our `core`', () => {
  it('hands a native event to the listener function that upstream wraps around it', () => {
    const remove = vi.fn();
    const addLevelListener = vi.fn(() => ({ remove }));
    const seam = seamFromCoreMock(
      { addLevelListener },
      { addLevelListener: 'Lib.levelDidChange' },
    );
    const listener = vi.fn();

    seam.default.addListener('Lib.levelDidChange', listener).remove();

    expect(addLevelListener).toHaveBeenCalledWith(listener);
    expect(remove).toHaveBeenCalledOnce();
  });

  it('answers a native method with the mock of the same name', async () => {
    const seam = seamFromCoreMock({ getLevelAsync: async () => 0.5 }, {});

    await expect(Reflect.get(seam.default, 'getLevelAsync')()).resolves.toBe(
      0.5,
    );
  });

  it('answers a native call written without the `Async` of our function', () => {
    const prevent = vi.fn();
    const seam = seamFromCoreMock({ preventThingAsync: prevent }, {});

    expect(Reflect.get(seam.default, 'preventThing')).toBe(prevent);
    expect(Reflect.get(seam.default, 'preventThingAsync')).toBe(prevent);
  });

  it('keeps a function that has both names as it is', () => {
    const own = vi.fn();
    const seam = seamFromCoreMock(
      { getThing: own, getThingAsync: vi.fn() },
      {},
    );

    expect(Reflect.get(seam.default, 'getThing')).toBe(own);
  });

  it('throws on an event name upstream does not use', () => {
    const seam = seamFromCoreMock(
      { addLevelListener: vi.fn() },
      { addLevelListener: 'Lib.levelDidChange' },
    );

    expect(() => seam.default.addListener('Lib.levelChanged', vi.fn())).toThrow(
      'no listener of the mock takes the native event Lib.levelChanged',
    );
  });
});

describe('seam under the loader of the runtime', () => {
  const FAKE = { getThing: vi.fn() };
  const CORE = {
    Platform: { OS: 'ios' },
    requireNativeModule: (name: string) => `real ${name}`,
  };

  it('hands the fake to whoever asks for the wrapped module, required or optional', () => {
    const seam = seamUnderLoader(CORE, 'ExpoThing', { expoThing: FAKE });

    expect(seam.requireNativeModule('ExpoThing')).toBe(FAKE);
    expect(seam.requireOptionalNativeModule('ExpoThing')).toBe(FAKE);
  });

  it('leaves every other module and every other export to the runtime it was given', () => {
    const seam = seamUnderLoader(CORE, 'ExpoThing', { expoThing: FAKE });

    expect(seam.requireNativeModule('ExpoGo')).toBe('real ExpoGo');
    expect(seam).toMatchObject({ Platform: { OS: 'ios' } });
  });

  it('throws for a required module the runtime it was given has no loader for', () => {
    const seam = seamUnderLoader({}, 'ExpoThing', { expoThing: FAKE });

    expect(() => seam.requireNativeModule('ExpoGo')).toThrow(
      'no fake loads the native module ExpoGo',
    );
  });

  // `expo-font` asks for `ExpoFontUtils` at load, and a device without it answers null
  it('answers null for an optional module the runtime it was given has no loader for', () => {
    const seam = seamUnderLoader({}, 'ExpoThing', { expoThing: FAKE });

    expect(seam.requireOptionalNativeModule('ExpoGo')).toBeNull();
  });

  // `expo-font` loads two modules in two files, and one hand mock fakes both
  it('hands each module named by an export of the mock the object that export holds', () => {
    const [loader, utils] = [{ kind: 'loader' }, { kind: 'utils' }];
    const names = { expoLoader: 'ExpoLoader', expoUtils: 'ExpoUtils' };

    const seam = seamUnderModules({}, names, {
      expoLoader: loader,
      expoUtils: utils,
    });

    expect(seam.requireNativeModule('ExpoLoader')).toBe(loader);
    expect(seam.requireOptionalNativeModule('ExpoUtils')).toBe(utils);
  });

  // `expo-notifications` loads a dozen modules, and a test fakes the one it drives
  it('answers an empty module for one the port loads and the mock holds no export for', () => {
    const names = { expoLoader: 'ExpoLoader', expoUtils: 'ExpoUtils' };

    const seam = seamUnderModules({}, names, { expoLoader: {} });

    expect(seam.requireOptionalNativeModule('ExpoUtils')).toEqual({});
    expect(seam.requireNativeModule('ExpoUtils')).toEqual({});
  });

  // A hook test mocks our `core`: its seam is what every module of the package answers with
  it('takes a seam of a `core` mock as the module under each export', () => {
    const seam = seamFromCoreMock({ getThing: () => 1 }, {});
    const names = { expoLoader: 'ExpoLoader', expoUtils: 'ExpoUtils' };

    const modules = seamOfEveryModule(seam, names);

    expect(modules).toEqual({
      expoLoader: seam.default,
      expoUtils: seam.default,
    });
  });

  // A library upstream imports loads a module of its own, which a phone has as well
  it('answers an empty module for one a library loads that the port never does', () => {
    const seam = seamUnderModules({}, { expoLoader: 'ExpoLoader' }, {});

    expect(seam.requireNativeModule('Other')).toEqual({});
    expect(seam.requireOptionalNativeModule('Other')).toEqual({});
  });

  // A library such as `expo-crypto` extends a class of its module as it loads
  it('answers a module whose members a library can extend, when the port loads none of its own', () => {
    const loaded = seamUnderModules({}, {}, {}).requireNativeModule('Crypto');
    if (typeof loaded !== 'object' || loaded === null)
      throw new Error('the module is not an object');
    const Base = Reflect.get(loaded, 'EncryptionKey');
    class Key extends Base {}

    expect(new Key()).toBeInstanceOf(Key);
    expect(
      Reflect.apply(Reflect.get(loaded, 'digest'), loaded, []),
    ).toBeUndefined();
  });

  it('keeps the loader the runtime mock of the test brought', () => {
    const asked: string[] = [];
    const core = {
      requireNativeModule: (name: string) => asked.push(name),
    };

    const seam = seamUnderModules(core, { expoLoader: 'ExpoLoader' }, {});
    seam.requireNativeModule('Other');

    expect(asked).toEqual(['Other']);
  });

  // `expo-font` takes a server mock for its native module where `window` is undefined
  it('is loaded where `window` exists, as it does on a React Native host', () => {
    expect(typeof window).toBe('object');
  });
});

describe('seam over a mock of our native-module file', () => {
  it('is the very object the test mutates, as the default export', () => {
    const native = { isSupported: true };

    expect(seamFromModuleMock({ expoThing: native }).default).toBe(native);
  });

  it('leaves out a constant the file exports beside the module', () => {
    const native = { isSupported: true };

    expect(
      seamFromModuleMock({ expoThing: native, ON_THING_EVENT: 'onThing' })
        .default,
    ).toBe(native);
  });

  it('throws when the mock has more than one module', () => {
    expect(() => seamFromModuleMock({ one: {}, two: {} })).toThrow(
      'a native module mock must have one export, found: one, two',
    );
  });

  it('throws when the mock exports no module', () => {
    expect(() => seamFromModuleMock({ ON_THING_EVENT: 'onThing' })).toThrow(
      'a native module mock must have one export, found: ON_THING_EVENT',
    );
  });
});

// A hand `Platform` stands for a phone's, and upstream calls `Platform.select` on it
describe('a mock of `react-native` with a `Platform`', () => {
  const select = (mock: Record<string, unknown>) => {
    const { Platform } = completePlatform(mock);
    return typeof Platform === 'object' && Platform !== null
      ? Reflect.get(Platform, 'select')
      : undefined;
  };

  it('answers `select` with the branch of its `OS`', () => {
    const fn = select({ Platform: { OS: 'ios' } });

    expect(fn({ ios: 'i', android: 'a', default: 'd' })).toBe('i');
    expect(fn({ android: 'a', native: 'n', default: 'd' })).toBe('n');
    expect(fn({ android: 'a', default: 'd' })).toBe('d');
  });

  it('keeps a `select` the test wrote', () => {
    const written = () => 'written';

    expect(select({ Platform: { OS: 'ios', select: written } })).toBe(written);
  });

  // `expo-linking` reads `Linking` from it as it loads, and a phone's has one
  it('gets a `Linking` where the test wrote none, and keeps one it wrote', () => {
    const written = { openURL: () => 1 };

    expect(completePlatform({ Platform: { OS: 'ios' } })).toHaveProperty(
      'Linking',
      {},
    );
    expect(
      completePlatform({ Platform: { OS: 'ios' }, Linking: written }),
    ).toHaveProperty('Linking', written);
  });

  // A test changes its `OS` between cases through a getter, which has to stay one
  it('follows a `Platform` the test makes a getter of', () => {
    let os = 'ios';
    const completed = completePlatform({
      get Platform() {
        return { OS: os };
      },
    });
    const { Platform } = completed;
    const first =
      typeof Platform === 'object' && Platform !== null
        ? Reflect.get(Platform, 'select')({ ios: 'i', android: 'a' })
        : undefined;
    os = 'android';
    const next = completed.Platform;
    const second =
      typeof next === 'object' && next !== null
        ? Reflect.get(next, 'select')({ ios: 'i', android: 'a' })
        : undefined;

    expect([first, second]).toEqual(['i', 'a']);
  });

  it('is left alone when the mock has no `Platform`', () => {
    const mock = { PixelRatio: 2 };

    expect(completePlatform(mock)).toBe(mock);
  });
});
