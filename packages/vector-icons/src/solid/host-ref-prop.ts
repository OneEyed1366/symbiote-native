import { createEffect, createSignal, on, onCleanup } from 'solid-js';
import type { Ref } from 'solid-js';
import type { IHostInstance } from '@symbiote-native/solid';

export function forwardHostRefProp(
  ref: Ref<IHostInstance> | undefined,
): ((node: IHostInstance | null) => void) | undefined {
  if (typeof ref !== 'function') return undefined;
  return node => {
    if (node !== null) return ref(node);
  };
}

type IRefProp<T> = { current: T | null } | ((node: T | null) => unknown);

export function bindHostRefProp<T extends object>(
  read: () => IRefProp<T> | undefined,
): (node: T) => void {
  const [node, setNode] = createSignal<T>();
  createEffect(
    on([node, read], ([current, ref]) => {
      if (current === undefined || ref === undefined) return;
      if (typeof ref === 'function') {
        const release = ref(current);
        onCleanup(() => {
          if (typeof release === 'function') release();
          else ref(null);
        });
        return;
      }
      ref.current = current;
      onCleanup(() => {
        ref.current = null;
      });
    }),
  );
  return next => {
    setNode(() => next);
  };
}
