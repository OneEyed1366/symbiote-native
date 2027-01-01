import { runEffect } from './effect';
import { mountHandleReader } from '@symbiote-native/engine/port-runtime';

export function mountHandle<T extends object>(
  make: () => T | null,
  deps?: (() => unknown)[],
) {
  return mountHandleReader(make, runEffect, { current: null }, deps);
}
