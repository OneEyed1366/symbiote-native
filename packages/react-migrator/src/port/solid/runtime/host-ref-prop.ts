import { createEffect, createSignal, on, onCleanup, untrack } from 'solid-js';
import type { Ref } from 'solid-js';
import type { IHostInstance } from '@symbiote-native/solid';

export function forwardHostRefProp(
  ref: Ref<IHostInstance> | null | undefined,
  shouldClear?: boolean,
): ((node: IHostInstance | null) => void) | undefined;
export function forwardHostRefProp<T>(
  ref: ((node: T) => void) | { readonly current: T | null } | null | undefined,
  shouldClear?: boolean,
): ((node: T | null) => void) | undefined;
export function forwardHostRefProp(
  ref: unknown,
  shouldClear = false,
): ((node: never) => void) | undefined {
  if (typeof ref !== 'function') return undefined;
  return (node: unknown) => {
    if (node !== null || shouldClear)
      return Reflect.apply(ref, undefined, [node]);
  };
}

type IRefProp<T> = null | { current: T | null } | ((node: T | null) => unknown);

// Preserves custom enumerable fields attached to a ref callback (such as `rngh`)
function syncRefFields(
  target: object,
  source: unknown,
  copied: Set<string | symbol>,
): void {
  for (const key of copied) {
    Reflect.deleteProperty(target, key);
  }
  copied.clear();
  if (
    typeof source !== 'function' &&
    (typeof source !== 'object' || source === null)
  ) {
    return;
  }
  for (const key of Reflect.ownKeys(source)) {
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    if (descriptor === undefined || !descriptor.enumerable) continue;
    Object.defineProperty(target, key, descriptor);
    copied.add(key);
  }
}

export function bindHostRefProp<T>(
  read: () => IRefProp<T> | undefined,
): (node: T | null) => void;
export function bindHostRefProp<T>(
  read: () => Ref<T> | undefined,
): (node: T | null) => void;
// Solid ref props are `Ref<T>` rather than a React ref box; `RefObject` callers still match above
export function bindHostRefProp(read: () => unknown): (node: unknown) => void {
  const [node, setNode] = createSignal<unknown>();
  const copied = new Set<string | symbol>();
  const setter = (next: unknown) => {
    setNode(() => next);
  };
  syncRefFields(setter, untrack(read), copied);
  createEffect(
    on([node, read], ([current, ref]) => {
      syncRefFields(setter, ref, copied);
      if (current === undefined || current === null || ref == null) return;
      if (typeof ref === 'function') {
        const release: unknown = Reflect.apply(ref, undefined, [current]);
        onCleanup(() => {
          if (typeof release === 'function') release();
          else Reflect.apply(ref, undefined, [null]);
        });
        return;
      }
      if (typeof ref !== 'object' || !('current' in ref)) return;
      ref.current = current;
      onCleanup(() => {
        ref.current = null;
      });
    }),
  );
  return setter;
}
