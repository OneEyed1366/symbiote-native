// Mounts a rune in a bare Svelte component; the box it hands back is read through `current`
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import type { IMountedHook, IMountHook } from './mounted-hook.fixture';
import Probe from './probe.fixture.svelte';

// What a scenario of every target imports as `mount-target.fixture`
export const mountTarget: IMountHook = hook => mountSvelteHook(9_966, hook);

export function mountSvelteHook(
  rootTag: number,
  hook: () => unknown,
): IMountedHook {
  let held: unknown;
  mount(rootTag, Probe, {
    hook,
    expose: (given: unknown) => {
      held = given;
    },
  });
  const read = (): unknown => Reflect.get(Object(held), 'current');
  return { first: read(), read, unmount: () => unmount(rootTag) };
}
