declare const process: { env: { NODE_ENV?: string } };
import { Platform } from '@symbiote-native/engine';
import type {
  ExpoAssetModule,
  ExpoFontLoaderModule,
  ExpoFontUtilsModule,
} from './expo-global';
import type { FontSource } from './types';
export type { LoadAsyncAsset } from './expo-global';
if (Platform.OS === 'web' && globalThis.expo) {
  try {
    // Optional native module must be loaded synchronously when available.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('expo-font');
  } catch (_err) { /* Optional module is unavailable. */ }
}
type ExpoGlobalType = {
  modules: {
    ExpoAsset: ExpoAssetModule;
    ExpoFontLoader: ExpoFontLoaderModule;
  };
};
function getIsDynamicLoadingSupported(globalObj: any): globalObj is {
  expo: ExpoGlobalType;
} {
  const expoModules = globalObj?.expo?.modules;
  return (
    !!expoModules &&
    (Platform.OS === 'web' ||
      typeof expoModules.ExpoAsset?.downloadAsync === 'function') &&
    typeof expoModules.ExpoFontLoader?.getLoadedFonts === 'function' &&
    typeof expoModules.ExpoFontLoader?.loadAsync === 'function'
  );
}
export function getIsRenderToImageSupported(globalObj: any): globalObj is {
  expo: {
    modules: {
      ExpoFontUtils: ExpoFontUtilsModule;
    };
  };
} {
  return (
    typeof globalObj?.expo?.modules?.ExpoFontUtils?.renderToImageAsync ===
    'function'
  );
}
export function assertExpoModulesPresent(
  globalObj: unknown,
): asserts globalObj is {
  expo: ExpoGlobalType;
} {
  if (!getIsDynamicLoadingSupported(globalObj)) {
    throw new Error(
      'Dynamic font loading not supported. Upgrade to latest expo and expo-font.',
    );
  }
}
let dynamicFontLoadingOverride: boolean | null = null;
export const isDynamicLoadingSupported = () =>
  getIsDynamicLoadingSupported(globalThis);
export const setDynamicLoadingEnabled = (value: boolean): boolean => {
  if (!getIsDynamicLoadingSupported(globalThis)) {
    if (process.env.NODE_ENV !== 'production' && !!value) {
      const expoModules = globalThis.expo?.modules;
      const hasNecessaryExpoModules =
        (Platform.OS === 'web' || !!expoModules?.ExpoAsset) &&
        !!expoModules?.ExpoFontLoader;
      const message = hasNecessaryExpoModules
        ? 'Expo is installed, but does not support dynamic font loading. Make sure to use Expo SDK 54 or newer.'
        : 'Necessary Expo modules not found. Dynamic font loading is not available when necessary Expo modules are not present.';
      console.error(message);
    }
    return false;
  }
  dynamicFontLoadingOverride = !!value;
  return true;
};
export const isDynamicLoadingEnabled = (): boolean =>
  dynamicFontLoadingOverride ?? getIsDynamicLoadingSupported(globalThis);
type ErrorCallback = (args: {
  error: Error;
  fontFamily: string;
  fontSource: FontSource;
}) => void;
let dynamicLoadingErrorCallback: undefined | ErrorCallback;
export const setDynamicLoadingErrorCallback = (callback: ErrorCallback) => {
  dynamicLoadingErrorCallback = callback;
};
export const getErrorCallback = () => dynamicLoadingErrorCallback;
