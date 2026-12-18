// Mounts a composable in a bare Vue component; a ref it hands back is read through `unref`
import { defineComponent, h, unref } from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import type { IMountedHook, IMountHook } from './mounted-hook.fixture';

// What a scenario of every target imports as `mount-target.fixture`
export const mountTarget: IMountHook = hook => mountVueHook(9_965, hook);

export function mountVueHook(
  rootTag: number,
  hook: () => unknown,
): IMountedHook {
  let held: unknown;
  mount(
    rootTag,
    defineComponent({
      setup: () => {
        held = hook();
        return () => h('text', {}, 'hook');
      },
    }),
  );
  const read = (): unknown => unref(held);
  return { first: read(), read, unmount: () => unmount(rootTag) };
}
