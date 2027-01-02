// Shared, platform-neutral Platform bits: the public select/OS types, the static
// PlatformStatic shape, and the native PlatformConstants resolution machinery: the
// one place both platform.ios.ts and platform.android.ts pull from. Each platform file
// owns only what genuinely differs: the OS literal, the constants shape + guard, the
// select precedence, and the device-class getters. The filename is the selector (Metro
// picks platform.ios / platform.android by host); no Platform.OS read lives here.

import { dlog } from '../debug';
import { getNativeModule } from '../native-modules';

// The native module name RN registers PlatformConstants under, identical on both
// platforms; only getConstants()'s SHAPE differs, which each platform file guards.
export const PLATFORM_CONSTANTS = 'PlatformConstants';

// Native unresolvable (headless, or a binary without it): RN's getters would throw,
// but a Platform read must never crash a render, so getters fall back to neutral
// defaults. '' mirrors iOS "unknown OS version"; Android uses 0 for an unknown API level.
export const UNKNOWN_VERSION = '';

export type IPlatformOSType =
  'ios' | 'android' | 'macos' | 'windows' | 'web' | 'native';

// RN's Platform.select spec: any subset of OS keys, optionally with `default`. Each
// platform resolver consults only its own key, then `native`, then `default`.
export type IPlatformSelectSpec<T> = {
  ios?: T;
  android?: T;
  macos?: T;
  windows?: T;
  web?: T;
  native?: T;
  default?: T;
};

// A spec with a `default`, or with every OS, always picks a value, as RN types it
type IPlatformSelectTotal<T> =
  (IPlatformSelectSpec<T> & { default: T }) | { [P in IPlatformOSType]: T };

export type IPlatformSelect = {
  <T>(spec: IPlatformSelectTotal<T>): T;
  <T>(spec: IPlatformSelectSpec<T>): T | undefined;
};

// A host's precedence: its own key, then `native`, then `default`
// `in`, not truthiness, so an explicit `undefined`/`false`/`0` under a present key still wins
export function createSelect(os: 'ios' | 'android'): IPlatformSelect {
  function select<T>(spec: IPlatformSelectTotal<T>): T;
  function select<T>(spec: IPlatformSelectSpec<T>): T | undefined;
  function select<T>(spec: IPlatformSelectSpec<T>): T | undefined {
    if (os in spec) return spec[os];
    if ('native' in spec) return spec.native;
    return spec.default;
  }
  return select;
}

// Generic over the host's `getConstants()` shape, which differs per platform
// `isPad` and `isMacCatalyst` stay so app code branches the same way, off iOS they are false
type IPlatformCommon<TConstants> = {
  readonly constants: TConstants | undefined;
  readonly isPad: boolean;
  readonly isTV: boolean;
  readonly isVision: boolean;
  readonly isTesting: boolean;
  readonly isDisableAnimations: boolean;
  readonly isMacCatalyst: boolean;
  readonly select: IPlatformSelect;
};

// `Version` is a number on Android and a string elsewhere, so `OS` narrows it as in RN's types
export type IPlatformStatic<TConstants> = IPlatformCommon<TConstants> &
  (
    | { readonly OS: 'android'; readonly Version: number }
    | {
        readonly OS: Exclude<IPlatformOSType, 'android'>;
        readonly Version: string;
      }
  );

// Cached `getConstants()` resolver behind a structural guard, with no per-call cast
// A payload the `guard` rejects counts as "module absent" and is retried on the next read
export function createConstantsResolver<TConstants>(
  guard: (value: unknown) => value is TConstants,
): () => TConstants | undefined {
  let cached: TConstants | undefined;
  return () => {
    if (cached !== undefined) return cached;

    const module = getNativeModule<{ getConstants(): TConstants }>(
      PLATFORM_CONSTANTS,
    );
    if (module === null) {
      dlog(
        'Platform: PlatformConstants not resolvable via native bridge — using defaults',
      );
      return undefined;
    }

    const constants: unknown = module.getConstants();
    if (!guard(constants)) {
      dlog(
        'Platform: PlatformConstants.getConstants() returned an unexpected shape — using defaults',
      );
      return undefined;
    }

    dlog('Platform: resolved PlatformConstants');
    cached = constants;
    return cached;
  };
}

// Metro's `__DEV__` global: `true` in a dev bundle, `false` in release. Read off globalThis so a
// host that never defines it (headless tooling) counts as release, like any unset flag.
export function isDevBuild(): boolean {
  return Reflect.get(globalThis, '__DEV__') === true;
}

// RN's `isTesting`: the native flag in a dev build only (`if (__DEV__) … return false`).
export function gatedIsTesting(
  constants: { isTesting?: boolean } | undefined,
): boolean {
  return isDevBuild() && (constants?.isTesting ?? false);
}
