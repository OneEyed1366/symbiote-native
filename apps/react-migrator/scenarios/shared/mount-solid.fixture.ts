// Runs a Solid primitive in a root of its own; an accessor it hands back is read by calling it
import { createRoot } from 'solid-js';
import type { IMountedHook } from './mounted-hook.fixture';

// What a scenario of every target imports as `mount-target.fixture`
export const mountTarget = (hook: () => unknown): IMountedHook =>
  mountSolidHook(hook);

export function mountSolidHook(hook: () => unknown): IMountedHook {
  let disposeRoot: (() => void) | undefined;
  const held = createRoot(dispose => {
    disposeRoot = dispose;
    return hook();
  });
  const read = (): unknown => (typeof held === 'function' ? held() : undefined);
  return {
    first: read(),
    read,
    // A root disposed twice would run its cleanups twice
    unmount: () => {
      disposeRoot?.();
      disposeRoot = undefined;
    },
  };
}
