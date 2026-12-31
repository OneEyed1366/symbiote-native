// Copied next to a port whose function ref has to narrow what Vue hands it to the engine node
import { whenCommitted } from '@symbiote-native/engine';
import type { IHostInstance } from '@symbiote-native/vue';
export { hostInstance } from '@symbiote-native/vue';

export function committedRef(
  attach: (node: IHostInstance) => void,
  detach?: () => void,
) {
  let current: IHostInstance | null = null;
  let cancel: (() => void) | undefined;
  let isAttached = false;
  return {
    set current(node: IHostInstance | null) {
      if (current === node) return;
      cancel?.();
      current = node;
      if (node === null) {
        if (isAttached) detach?.();
        isAttached = false;
        return;
      }
      cancel = whenCommitted(node, () => {
        isAttached = true;
        attach(node);
      });
    },
  };
}
