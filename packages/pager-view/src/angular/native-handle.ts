import { signal } from '@angular/core';
import { runEffect } from './effect';
import { mountHandleReader } from './handle-member';

export function mountHandle<T extends object>(
  make: () => T | null,
  deps?: (() => unknown)[],
) {
  const mounted = signal<T | null>(null);
  const slot = {
    get current() {
      return mounted();
    },
    set current(value: T | null) {
      mounted.set(value);
    },
  };
  return mountHandleReader(make, runEffect, slot, deps);
}
