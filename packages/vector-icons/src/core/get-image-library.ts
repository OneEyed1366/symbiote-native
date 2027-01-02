import * as NativeIconAPI from '@react-native-vector-icons/get-image';
import type { ImageOptions } from '@react-native-vector-icons/get-image';
import { isProcessableColor, processColor } from '@symbiote-native/engine';
import type { ImageResult } from './create-icon-source-cache';
import { getIsRenderToImageSupported } from './dynamicLoading/dynamic-loading-setting';

const globalRef = globalThis;
const hasExpoRenderToImage = getIsRenderToImageSupported(globalRef);

type IGetImageAPI = {
  getImageForFont(glyph: string, options: ImageOptions): Promise<ImageResult>;
  getImageForFontSync(glyph: string, options: ImageOptions): ImageResult;
};

export const ensureGetImageAvailable = (): IGetImageAPI => {
  // Check the linked native module first, then fall back to `ExpoFontUtils`
  try {
    NativeIconAPI.ensureNativeModuleAvailable();
    return NativeIconAPI;
  } catch {
    // Fall through to `ExpoFontUtils` when the native module is not linked
  }
  if (hasExpoRenderToImage) {
    const { ExpoFontUtils } = globalRef.expo.modules;
    return {
      getImageForFont: async (glyph, options) => {
        const color = options.color ?? 'black';
        const processed = isProcessableColor(color)
          ? processColor(color)
          : undefined;
        if (typeof processed !== 'number') {
          throw new TypeError('Unsupported glyph color');
        }
        return await ExpoFontUtils.renderToImageAsync(glyph, {
          ...options,
          color: processed,
        });
      },
      getImageForFontSync: () => {
        throw new Error(
          'You attempted to call `getImageForFontSync`. Expo dev client with `@react-native-vector-icons/get-image` installed is required for this. Alternatively, call `getImageForFont` or generate the image yourself and bundle it with the app.',
        );
      },
    };
  }
  throw new Error(
    'Error in getImageSource / getImageSourceSync: You need to either (1) install `@react-native-vector-icons/get-image` or (2) use Expo SDK 54+ (Expo dev client or Expo Go). Check your setup and rebuild the app.',
  );
};
