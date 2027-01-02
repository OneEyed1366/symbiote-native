import { Platform } from '@symbiote-native/engine';

const runtime = globalThis as typeof globalThis & {
  'RN$Bridgeless'?: boolean;
  __turboModuleProxy?: unknown;
  nativeFabricUIManager?: unknown;
};

let warned = false;

type IReactNativeVersion = {
  major: number;
  minor: number;
  patch?: number | null;
};

function isValidVersion(
  version: IReactNativeVersion | undefined,
): version is IReactNativeVersion {
  if (!version) {
    return false;
  }
  const hasValidMajor = Number.isInteger(version.major) && version.major >= 0;
  const hasValidMinor = Number.isInteger(version.minor) && version.minor >= 0;
  return hasValidMajor && hasValidMinor;
}

function hasNewArchRuntime(): boolean {
  if (runtime['RN$Bridgeless'] === true) {
    return true;
  }
  return (
    runtime.nativeFabricUIManager != null || runtime.__turboModuleProxy != null
  );
}

// Kept apart from the warning guard so each RN version rule reads independently
function compatibilityMessage(
  version: IReactNativeVersion,
): string | undefined {
  const detected = `${version.major}.${version.minor}.${version.patch ?? 0}`;
  if (version.major === 0 && version.minor < 76) {
    return `React Native ${detected} is unsupported. v4 requires React Native 0.76+ with the New Architecture. Upgrade React Native and rebuild the native app.`;
  }
  if (version.major === 0 && version.minor < 82 && !hasNewArchRuntime()) {
    return `React Native ${detected} has no New Architecture runtime detected. v4 requires the New Architecture. Enable it in your app and rebuild the native app.`;
  }
  return undefined;
}

export function warnRuntimeCompatibility(): void {
  if (typeof __DEV__ === 'undefined' || !__DEV__ || warned) {
    return;
  }
  const version = Platform.constants?.reactNativeVersion;
  if (!isValidVersion(version)) {
    return;
  }
  const message = compatibilityMessage(version);
  if (message) {
    warned = true;
    console.warn(`[react-native-nfc-manager] ${message}`);
  }
}
