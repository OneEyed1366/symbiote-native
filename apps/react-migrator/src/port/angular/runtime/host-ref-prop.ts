import { afterRenderEffect, signal, untracked } from '@angular/core';

// Changing `innerRef` alone never fires the `ViewChild` setter
export function bindHostRefProp(read: () => unknown) {
  const current = signal<unknown>(null);
  afterRenderEffect(onCleanup => {
    const node = current();
    const ref = read();
    if (node == null || ref == null) return;
    if (typeof ref === 'function') {
      const release = untracked(() => ref(node));
      onCleanup(() => {
        if (typeof release === 'function') release();
        else ref(null);
      });
    } else if (typeof ref === 'object' && 'current' in ref) {
      ref.current = node;
      onCleanup(() => {
        ref.current = null;
      });
    }
  });
  return () => current.set;
}
