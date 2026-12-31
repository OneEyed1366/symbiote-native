import { runEffect } from './effect.svelte';
import { mountHandleReader } from './handle-member';

export function mountHandle<T extends object>(
  make: () => T | null,
  deps?: (() => unknown)[],
) {
  let current = $state.raw<T | null>(null);
  return mountHandleReader(
    make,
    runEffect,
    {
      get current() {
        return current;
      },
      set current(node: T | null) {
        current = node;
      },
    },
    deps,
  );
}
