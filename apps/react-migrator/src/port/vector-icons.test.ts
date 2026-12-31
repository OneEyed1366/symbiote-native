import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';
import { finishVectorIconPort } from './vector-icon-emission';

const FONT_ENTRY = 'dynamicLoading/dynamic-font-loading.ts';
const IMAGE_ENTRY = 'get-image-library.ts';
const files = {
  'index.ts': `
    export { loadFontAsync } from './dynamicLoading/dynamic-font-loading';
    export { ensureGetImageAvailable } from './get-image-library';
  `,
  [FONT_ENTRY]: `
      const loadPromises: { [fontSource: string]: Promise<void> } = {};
      export async function loadFontAsync(fontFamily: string, load: () => Promise<void>) {
        if (loadPromises[fontFamily]) return loadPromises[fontFamily];
        return (loadPromises[fontFamily] = load().finally(() => delete loadPromises[fontFamily]));
      }
    `,
  [IMAGE_ENTRY]: `
      import { processColor } from 'react-native';
      declare const opaqueColor: unique symbol;
      type ImageOptions = { color?: string | { readonly [opaqueColor]: true } };
      declare const ExpoFontUtils: {
        renderToImageAsync(glyph: string, options: { color: number }): Promise<string>;
      };
      export const ensureGetImageAvailable = () => ({
        getImageForFont: async (glyph: string, options: ImageOptions) => {
          return await ExpoFontUtils.renderToImageAsync(glyph, {
            ...options,
            color: processColor(options.color ?? 'black'),
          });
        },
      });
    `,
};

it.each([
  { target: PORT_TARGET.react, entry: FONT_ENTRY },
  { target: PORT_TARGET.angular, entry: IMAGE_ENTRY },
])('compiles the generated $entry on $target', ({ target, entry }) => {
  const port = portSource(`vector-icons-${target}`, files, target);
  finishVectorIconPort(port.outDir);

  expect(typecheckPort(port.outDir, target, {}, { entry }).join('\n')).toBe('');
});
