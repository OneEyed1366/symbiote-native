// Zero-config host bootstrap: wires the RN-backed seams from real react-native in one call
// Lives outside the main barrel (the "./bootstrap" export), so apps without RN never load it

import * as ReactNative from 'react-native';
import { processColor } from 'react-native';
// @ts-expect-error react-native ships no types for this internal path (plain .js)
import resolveAssetSource from 'react-native/Libraries/Image/resolveAssetSource';
import {
  isProcessableColor,
  setAssetSourceResolver,
  setColorProcessor,
  setImageSourceResolver,
  setNativeViewConfigSource,
  setPressabilityLoader,
  setReactNativeHost,
  type IColorValue,
  type IProcessedColorValue,
  type IPressabilityClass,
  type INativeViewConfig,
  type INativeViewConfigSource,
} from '@symbiote-native/engine';
// @ts-expect-error react-native ships no types for this internal path (plain .js)
import * as ReactNativeViewConfigRegistry from 'react-native/Libraries/Renderer/shims/ReactNativeViewConfigRegistry';

export type IBootstrapHostOptions = {
  colorProcessor?: (value: IColorValue) => IProcessedColorValue;
  imageSourceResolver?: (source: unknown) => unknown;
  assetSourceResolver?: (source: unknown) => unknown;
  nativeViewConfigSource?: INativeViewConfigSource;
  reactNative?: object;
  pressabilityLoader?: () => IPressabilityClass;
  debug?: boolean;
};

// Third-party Fabric views take events and prop processors from the RN `ViewConfig` registry
// `get` throws for an unknown name, so `undefined` answers for it
function defaultNativeViewConfigSource(
  name: string,
): INativeViewConfig | undefined {
  try {
    return ReactNativeViewConfigRegistry.get(name);
  } catch {
    return undefined;
  }
}

// Asset ids and `{uri}` sources go through RN's resolver before the shared render fns
// It is the module behind `Image.resolveAssetSource`, imported directly so the `Image` component
// (which loads React's renderer) stays out of every other adapter's bundle
function defaultImageSourceResolver(source: unknown): unknown {
  return resolveAssetSource(source);
}

// RN's `ColorValue` is opaque and `IColorValue` only mirrors its runtime shapes, so it is applied
// untyped, and a guard narrows what RN hands back, a color it rejects becomes `undefined`
function defaultColorProcessor(value: IColorValue): IProcessedColorValue {
  const processed: unknown = Reflect.apply(processColor, undefined, [value]);
  return isProcessableColor(processed) ? processed : undefined;
}

// RN's `Pressability` is not on its index and only `usePressability` needs it, so it loads on use
function defaultPressabilityLoader(): IPressabilityClass {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('react-native/Libraries/Pressability/Pressability').default;
}

// At import, not in `bootstrapHost`: `Dimensions.get('window')` atop an app file runs before it
setReactNativeHost(ReactNative);

export function bootstrapHost(options: IBootstrapHostOptions = {}): void {
  globalThis.__SYMBIOTE_DEBUG__ = options.debug ?? process.env.DEBUG === '1';
  setColorProcessor(options.colorProcessor ?? defaultColorProcessor);
  setImageSourceResolver(
    options.imageSourceResolver ?? defaultImageSourceResolver,
  );
  setAssetSourceResolver(
    options.assetSourceResolver ?? defaultImageSourceResolver,
  );
  // RN subscribes to `hardwareBackPress` when its BackHandler loads, and Android exits only if JS
  // answers it, so an app without a handler of its own needs it loaded at startup
  Reflect.get(options.reactNative ?? ReactNative, 'BackHandler');
  setNativeViewConfigSource(
    options.nativeViewConfigSource ?? defaultNativeViewConfigSource,
  );
  setReactNativeHost(options.reactNative ?? ReactNative);
  setPressabilityLoader(
    options.pressabilityLoader ?? defaultPressabilityLoader,
  );
}
