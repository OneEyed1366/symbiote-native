// `useAssets` hands back upstream's tuple: the loaded assets, and why loading them failed
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IMountHook } from '../shared/mounted-hook.fixture';

const MODULES = [1_337, 2_337];
const LOADED = [{ name: 'first' }, { name: 'second' }];
const FAILURE = new Error('load failed');

export const Asset = {
  loadAsync: vi.fn<(moduleIds: unknown) => Promise<unknown>>(),
};

export function describeAssets(
  mount: IMountHook,
  useAssets: (moduleIds: number[]) => unknown,
): void {
  describe('the tuple `useAssets` hands back', () => {
    beforeEach(() => {
      Asset.loadAsync.mockReset();
    });

    it('holds neither assets nor an error while they load', () => {
      Asset.loadAsync.mockReturnValue(new Promise(() => {}));

      const mounted = mount(() => useAssets(MODULES));

      expect(mounted.read()).toEqual([undefined, undefined]);
    });

    it('holds the assets once they load, asked for once with the modules given', async () => {
      Asset.loadAsync.mockResolvedValue(LOADED);

      const mounted = mount(() => useAssets(MODULES));

      await vi.waitFor(() =>
        expect(mounted.read()).toEqual([LOADED, undefined]),
      );
      expect(Asset.loadAsync).toHaveBeenCalledTimes(1);
      expect(Asset.loadAsync).toHaveBeenCalledWith(MODULES);
    });

    it('holds the reason the load failed', async () => {
      Asset.loadAsync.mockRejectedValue(FAILURE);

      const mounted = mount(() => useAssets(MODULES));

      await vi.waitFor(() =>
        expect(mounted.read()).toEqual([undefined, FAILURE]),
      );
    });
  });
}
