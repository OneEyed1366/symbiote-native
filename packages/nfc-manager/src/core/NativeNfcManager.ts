import {
  NativeModules,
  NativeEventEmitter,
  TurboModuleRegistry,
} from '@symbiote-native/engine';
import type {
  IEventSubscription,
  IEventValueSource,
} from '@symbiote-native/engine';
import { warnRuntimeCompatibility } from './runtimeCompatibility';

type INativeMethod = (...args: unknown[]) => void;

type ICodegenEventEmitter = (
  listener: (payload: unknown) => void,
) => IEventSubscription;

type INativeModule = Record<string, INativeMethod> &
  Record<string, unknown> & {
    addListener: (eventType: string) => void;
    removeListeners: (count: number) => void;
    onDiscoverTag?: ICodegenEventEmitter;
    onDiscoverBackgroundTag?: ICodegenEventEmitter;
    onSessionClosed?: ICodegenEventEmitter;
    onStateChanged?: ICodegenEventEmitter;
  };

const reactNativeGlobal = globalThis as typeof globalThis & {
  'RN$Bridgeless'?: boolean;
  __turboModuleProxy?: unknown;
};

const isTurboModuleEnabled =
  reactNativeGlobal['RN$Bridgeless'] === true ||
  reactNativeGlobal.__turboModuleProxy != null;

warnRuntimeCompatibility();

const nativeModules = NativeModules || {};
const NativeNfcManager = (
  isTurboModuleEnabled
    ? TurboModuleRegistry.get('NfcManager')
    : nativeModules.NfcManager
) as INativeModule;

if (!NativeNfcManager) {
  throw new Error(
    '[react-native-nfc-manager] The NfcManager native module is unavailable. Verify native linking and rebuild the native app after installing this package. Expo apps require a Development Build; Expo Go cannot load this module.',
  );
}

const legacyNfcManagerEmitter: IEventValueSource<unknown> =
  typeof NativeEventEmitter === 'function'
    ? new NativeEventEmitter(NativeNfcManager)
    : {
        addListener: () => ({
          remove: () => {},
        }),
      };

const codegenEventEmitters: Record<string, ICodegenEventEmitter | undefined> = {
  NfcManagerDiscoverTag: NativeNfcManager.onDiscoverTag,
  NfcManagerDiscoverBackgroundTag: NativeNfcManager.onDiscoverBackgroundTag,
  NfcManagerSessionClosed: NativeNfcManager.onSessionClosed,
  NfcManagerStateChanged: NativeNfcManager.onStateChanged,
};

const NfcManagerEmitter: IEventValueSource<unknown> = {
  addListener: (eventName, listener) => {
    const codegenEmitter = codegenEventEmitters[eventName];
    if (isTurboModuleEnabled && codegenEmitter) {
      return codegenEmitter(listener);
    }
    return legacyNfcManagerEmitter.addListener(eventName, listener);
  },
};

function callNative<T = unknown>(
  name: string,
  params: unknown[] = [],
): Promise<T> {
  const nativeMethod = NativeNfcManager[name] as INativeMethod | undefined;
  if (!nativeMethod) {
    throw new Error(`no such native method: "${name}"`);
  }
  if (!Array.isArray(params)) {
    throw new Error('params must be an array');
  }
  const createCallback =
    (
      resolve: (value: T | PromiseLike<T>) => void,
      reject: (reason?: unknown) => void,
    ) =>
    (err: unknown, result: T) => {
      if (err) {
        reject(err);
      } else {
        resolve(result);
      }
    };
  return new Promise((resolve, reject) => {
    const callback = createCallback(resolve, reject);
    const inputParams = [...params, callback];
    nativeMethod(...inputParams);
  });
}

export { NativeNfcManager, NfcManagerEmitter, callNative };
