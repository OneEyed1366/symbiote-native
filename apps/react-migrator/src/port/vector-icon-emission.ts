import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FONT_LOADER = 'dynamicLoading/dynamic-font-loading.ts';
const GLYPH_IMAGE = 'get-image-library.ts';
const ADAPTER_COLOR =
  /import \{ processColor \} from "@symbiote-native\/[\w-]+";/;
const GLYPH_COLOR =
  /color: processColor\(options\.color \?\? 'black'\)(?: as number)?/;

function replaceRequired(
  source: string,
  search: string | RegExp,
  replacement: string,
): string {
  const result = source.replace(search, replacement);
  if (result === source) {
    throw new Error(`Unexpected Vector Icons output around ${search}`);
  }
  return result;
}

function fixGlyphImage(source: string): string {
  const imported = replaceRequired(
    source,
    ADAPTER_COLOR,
    "import { processColor, isProcessableColor } from '@symbiote-native/engine';",
  );
  const guarded = replaceRequired(
    imported,
    /^( +)return await ExpoFontUtils\.renderToImageAsync\(glyph, \{/m,
    "$1const color = options.color ?? 'black';\n" +
      '$1const processed = isProcessableColor(color) ? processColor(color) : undefined;\n' +
      "$1if (typeof processed !== 'number') throw new TypeError('Unsupported glyph color');\n" +
      '$&',
  );
  return replaceRequired(guarded, GLYPH_COLOR, 'color: processed');
}

export function finishVectorIconPort(outDir: string): void {
  const loader = join(outDir, FONT_LOADER);
  const image = join(outDir, GLYPH_IMAGE);
  const cacheSource = replaceRequired(
    readFileSync(loader, 'utf8'),
    '[fontSource: string]: Promise<void>;',
    '[fontSource: string]: Promise<void> | undefined;',
  );
  const imageSource = fixGlyphImage(readFileSync(image, 'utf8'));
  writeFileSync(loader, cacheSource);
  writeFileSync(image, imageSource);
}
