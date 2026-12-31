// The fake native module of the splash screen and the reading of a hook's props
import { isRecord } from '@symbiote-native/engine';
import { vi } from 'vitest';
import type { IMountedHook } from '../shared/mounted-hook.fixture';

export const native = {
  getConstants: vi.fn((): Record<string, unknown> => ({
    darkModeEnabled: false,
  })),
  hide: vi.fn(async (_isFaded: boolean): Promise<void> => undefined),
  isVisible: vi.fn(() => true),
};

export const MANIFEST = {
  background: '#fff',
  darkBackground: '#000',
  logo: { width: 100, height: 50 },
};

export const BRANDED = {
  ...MANIFEST,
  brand: { bottom: 20, width: 80, height: 30 },
};

export function recordAt(from: Record<string, unknown>, key: string) {
  const found = from[key];
  if (!isRecord(found)) throw new Error(`the hook handed back no ${key}`);
  return found;
}

// The props the hook hands back for the container, the logo and the brand
export function partsOf(mounted: IMountedHook) {
  const value = mounted.read();
  if (!isRecord(value)) throw new Error('the hook handed back no props');
  return {
    container: recordAt(value, 'container'),
    logo: recordAt(value, 'logo'),
    brand: recordAt(value, 'brand'),
  };
}

export function fire(props: Record<string, unknown>, key: string): void {
  const run = props[key];
  if (typeof run !== 'function') throw new Error(`no ${key} to run`);
  Reflect.apply(run, undefined, []);
}
