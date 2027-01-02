// What upstream's JS layer takes from `expo-modules-core` as a value, for the oracle's runs
// The real package needs a native runtime and `react-native` sources, vitest loads neither
export const PermissionStatus = {
  DENIED: 'denied',
  GRANTED: 'granted',
  UNDETERMINED: 'undetermined',
} as const;

// A React Native host defines `window`, and upstream picks a server mock without one
Object.assign(globalThis, { window: globalThis });

// The runtime's own `Platform`, which a headless run reports as a phone
export const Platform = {
  OS: 'ios',
  select: <T>(spec: { ios?: T; native?: T; default?: T }): T | undefined =>
    spec.ios ?? spec.native ?? spec.default,
  isDOMAvailable: false,
};

// A headless run has no Expo Go host
export const isRunningInExpoGo = (): boolean => false;

type IListener = (...args: never[]) => void;

// The native event bus is the host's, so a headless run hands events in through `emit`
export class LegacyEventEmitter {
  private readonly listeners = new Map<string, Set<IListener>>();

  private readonly nativeModule: object;

  constructor(nativeModule: object) {
    this.nativeModule = nativeModule;
  }

  // A module that takes subscriptions is the event source, else the emitter keeps them
  addListener(eventName: string, listener: IListener): { remove: () => void } {
    const subscribe: unknown = Reflect.get(this.nativeModule, 'addListener');
    if (typeof subscribe === 'function')
      return Reflect.apply(subscribe, this.nativeModule, [eventName, listener]);
    const held = this.listeners.get(eventName) ?? new Set<IListener>();
    held.add(listener);
    this.listeners.set(eventName, held);
    return { remove: () => held.delete(listener) && undefined };
  }

  removeAllListeners(eventName: string): void {
    this.listeners.delete(eventName);
  }

  emit(eventName: string, ...args: unknown[]): void {
    for (const listener of this.listeners.get(eventName) ?? [])
      Reflect.apply(listener, undefined, args);
  }
}

// Base classes a library extends as it loads, before it asks for any module
export class NativeModule {}

export class SharedObject {}

export const uuid = { v4: (): string => globalThis.crypto.randomUUID() };

export class CodedError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export class UnavailabilityError extends CodedError {
  constructor(moduleName: string, propertyName: string) {
    super(
      'ERR_UNAVAILABLE',
      `The method or property ${moduleName}.${propertyName} is not available on ios, ` +
        `are you sure you've linked all the native dependencies properly?`,
    );
  }
}
