// The cases of upstream's text-to-image call, one list for every framework
import { beforeEach, describe, expect, it, vi } from 'vitest';

type IRendered = { uri: string; width: number; height: number; scale: number };

const RENDERED: IRendered = {
  uri: 'file:///cache/glyphs.png',
  width: 24,
  height: 24,
  scale: 2,
};

export const native = {
  renderToImageAsync: vi.fn(
    async (_glyphs: string, _options?: object): Promise<IRendered> => RENDERED,
  ),
};

// What a scenario takes from the copy it runs against
export type IFontUtilsCopy = {
  renderToImageAsync: (
    glyphs: string,
    options?: { fontFamily?: string; size?: number; color?: string },
  ) => Promise<IRendered>;
};

export function describeFontUtils(unit: IFontUtilsCopy): void {
  // Before, not after: a case reads the calls of its own only
  beforeEach(() => vi.clearAllMocks());

  describe('renderToImageAsync, as upstream makes it', () => {
    it('answers what the native module renders', async () => {
      await expect(unit.renderToImageAsync('A')).resolves.toEqual(RENDERED);
    });

    it('hands the native module the glyphs and the options as given', async () => {
      await unit.renderToImageAsync('AB', { fontFamily: 'Inter', size: 32 });

      expect(native.renderToImageAsync).toHaveBeenCalledWith('AB', {
        fontFamily: 'Inter',
        size: 32,
        color: undefined,
      });
    });
  });
}
