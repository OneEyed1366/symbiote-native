// The cases of upstream's font loading and `useFonts`, one list for every framework
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { macrotask } from '../shared/mounted-hook.fixture';
import type { IMountHook } from '../shared/mounted-hook.fixture';

export const native = {
  getLoadedFonts: vi.fn((): string[] => []),
  loadAsync: vi.fn(
    async (_family: string, _localUri: string): Promise<void> => undefined,
  ),
  unloadAsync: vi.fn(
    async (_family: string, _options?: object): Promise<void> => undefined,
  ),
  unloadAllAsync: vi.fn(async (): Promise<void> => undefined),
};

// The asset package resolves a source to a file, and downloading it sets `localUri`
export class FakeAsset {
  downloaded = false;
  localUri: string | null = null;
  readonly uri: string;

  constructor(uri: string) {
    this.uri = uri;
  }

  static fromURI(uri: string): FakeAsset {
    return new FakeAsset(uri);
  }

  static fromModule(id: number): FakeAsset {
    return new FakeAsset(`module-${id}`);
  }

  async downloadAsync(): Promise<void> {
    this.downloaded = true;
    this.localUri = `file:///cache/${this.uri}`;
  }
}

// What a scenario takes from the copy it runs against
export type IFontCopy = {
  loadAsync: (
    family: string | Record<string, string>,
    source?: string,
  ) => Promise<void>;
  isLoaded: (family: string) => boolean;
  isLoading: (family: string) => boolean;
  getLoadedFonts: () => string[];
  unloadAsync: (
    family: string | Record<string, object>,
    options?: object,
  ) => Promise<void>;
  unloadAllAsync: () => Promise<void>;
  useFonts: (map: Record<string, string>) => unknown;
};

// The cache and the pending loads live at module level, so each case takes names of its own
let named = 0;
const family = (): string => `Font${++named}`;
const uriOf = (name: string): string => `https://fonts.test/${name}.ttf`;

function describeLoading(unit: IFontCopy): void {
  it('downloads the source and hands the native module the file it landed in', async () => {
    const name = family();

    await unit.loadAsync(name, uriOf(name));

    expect(native.loadAsync).toHaveBeenCalledWith(
      name,
      `file:///cache/${uriOf(name)}`,
    );
    expect(unit.isLoaded(name)).toBe(true);
  });

  it('loads each font of a map', async () => {
    const [one, two] = [family(), family()];

    await unit.loadAsync({ [one]: uriOf(one), [two]: uriOf(two) });

    expect(native.loadAsync).toHaveBeenCalledTimes(2);
    expect([unit.isLoaded(one), unit.isLoaded(two)]).toEqual([true, true]);
  });

  it('does not load a font that is already loaded', async () => {
    const name = family();
    await unit.loadAsync(name, uriOf(name));

    await unit.loadAsync(name, uriOf(name));

    expect(native.loadAsync).toHaveBeenCalledTimes(1);
  });

  it('shares one native call between loads of the same font made together', async () => {
    const name = family();

    const loads = Promise.all([
      unit.loadAsync(name, uriOf(name)),
      unit.loadAsync(name, uriOf(name)),
    ]);

    expect(unit.isLoading(name)).toBe(true);
    await loads;
    expect(native.loadAsync).toHaveBeenCalledTimes(1);
    expect(unit.isLoading(name)).toBe(false);
  });
}

function describeLoadFailures(unit: IFontCopy): void {
  it('leaves the font unloaded and rethrows when the native load fails', async () => {
    const name = family();
    native.loadAsync.mockRejectedValueOnce(new Error('native failed'));

    await expect(unit.loadAsync(name, uriOf(name))).rejects.toThrow(
      'native failed',
    );

    expect(unit.isLoaded(name)).toBe(false);
    expect(unit.isLoading(name)).toBe(false);
  });

  it('rejects a font with no source as ERR_FONT_SOURCE', async () => {
    await expect(unit.loadAsync(family(), undefined)).rejects.toMatchObject({
      code: 'ERR_FONT_SOURCE',
    });
  });

  it('rejects a source given beside a map as ERR_FONT_API', async () => {
    const name = family();

    await expect(
      unit.loadAsync({ [name]: uriOf(name) }, uriOf(name)),
    ).rejects.toMatchObject({ code: 'ERR_FONT_API' });
  });

  it('knows a font the native module already holds', () => {
    const name = family();
    native.getLoadedFonts.mockReturnValueOnce([name]);

    expect(unit.isLoaded(name)).toBe(true);
  });

  it('lists the fonts the native module holds', () => {
    native.getLoadedFonts.mockReturnValueOnce(['One', 'Two']);

    expect(unit.getLoadedFonts()).toEqual(['One', 'Two']);
  });
}

// The next native load stays pending until the function returned is called
function holdNextLoad(): () => void {
  let finish: () => void = () => undefined;
  native.loadAsync.mockImplementationOnce(
    () =>
      new Promise<void>(resolve => {
        finish = resolve;
      }),
  );
  return () => finish();
}

// The method is taken off the native object, as it is on a platform that has none
async function withoutNative(
  method: 'unloadAsync' | 'unloadAllAsync',
  run: () => Promise<unknown>,
): Promise<void> {
  const kept = native[method];
  Reflect.deleteProperty(native, method);
  try {
    await run();
  } finally {
    Reflect.set(native, method, kept);
  }
}

function describeUnloading(unit: IFontCopy): void {
  it('hands the native module a loaded font to unload, with its options', async () => {
    const name = family();
    await unit.loadAsync(name, uriOf(name));

    await unit.unloadAsync(name, { display: 'swap' });

    expect(native.unloadAsync).toHaveBeenCalledWith(name, { display: 'swap' });
    expect(unit.isLoaded(name)).toBe(false);
  });

  it('leaves a font that was never loaded alone', async () => {
    await unit.unloadAsync(family());

    expect(native.unloadAsync).not.toHaveBeenCalled();
  });

  it('rejects options given beside a map as ERR_FONT_API', async () => {
    await expect(
      unit.unloadAsync({ [family()]: {} }, {}),
    ).rejects.toMatchObject({ code: 'ERR_FONT_API' });
  });
}

function describeUnloadAll(unit: IFontCopy): void {
  it('empties the cache and the native module together', async () => {
    const name = family();
    await unit.loadAsync(name, uriOf(name));

    await unit.unloadAllAsync();

    expect(native.unloadAllAsync).toHaveBeenCalledTimes(1);
    expect(unit.isLoaded(name)).toBe(false);
  });

  it('refuses to unload everything while a font is loading, as ERR_UNLOAD', async () => {
    const name = family();
    const finish = holdNextLoad();
    const loading = unit.loadAsync(name, uriOf(name));
    await macrotask();

    await expect(unit.unloadAllAsync()).rejects.toMatchObject({
      code: 'ERR_UNLOAD',
    });

    finish();
    await loading;
  });

  it.each(['unloadAsync', 'unloadAllAsync'] as const)(
    'is unavailable where the native module has no %s',
    async method => {
      await withoutNative(method, async () => {
        await expect(
          method === 'unloadAsync'
            ? unit.unloadAsync(family())
            : unit.unloadAllAsync(),
        ).rejects.toMatchObject({ code: 'ERR_UNAVAILABLE' });
      });
    },
  );
}

function describeHook(unit: IFontCopy, mount: IMountHook): void {
  it('holds not loaded until the fonts are, and then loaded', async () => {
    const name = family();

    const hook = mount(() => unit.useFonts({ [name]: uriOf(name) }));

    expect(hook.first).toEqual([false, null]);
    await vi.waitFor(() => expect(hook.read()).toEqual([true, null]));
  });

  it('is loaded at once for fonts that already are', async () => {
    const name = family();
    await unit.loadAsync(name, uriOf(name));

    const hook = mount(() => unit.useFonts({ [name]: uriOf(name) }));

    expect(hook.first).toEqual([true, null]);
  });

  it('holds the error the load failed with', async () => {
    const name = family();
    const failure = new Error('native failed');
    native.loadAsync.mockRejectedValueOnce(failure);

    const hook = mount(() => unit.useFonts({ [name]: uriOf(name) }));

    await vi.waitFor(() => expect(hook.read()).toEqual([false, failure]));
  });

  it('holds nothing new for a load that ends after unmount', async () => {
    const name = family();
    const finish = holdNextLoad();
    const hook = mount(() => unit.useFonts({ [name]: uriOf(name) }));
    await macrotask();

    hook.unmount();
    finish();
    await macrotask();

    expect(hook.read()).toEqual([false, null]);
  });
}

export function describeFont(unit: IFontCopy, mount: IMountHook): void {
  // Before, not after: the screen takes a case's mount down only once the case is over
  beforeEach(() => vi.clearAllMocks());

  describe('font loading, as upstream does it', () => {
    describeLoading(unit);
    describeLoadFailures(unit);
  });

  describe('font unloading, as upstream does it', () => {
    describeUnloading(unit);
    describeUnloadAll(unit);
  });

  describe('useFonts, as upstream holds it', () => {
    describeHook(unit, mount);
  });
}
