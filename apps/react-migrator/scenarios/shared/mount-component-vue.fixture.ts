// Mounts a Vue component with props a scenario can change, one root for each mount
import { defineComponent, h, reactive } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import type {
  IMountComponent,
  IMountedComponent,
} from './mounted-component.fixture';

const isComponent = (value: unknown): value is Component =>
  typeof value === 'function' || (typeof value === 'object' && value !== null);

let mounts = 0;

// What a scenario of every target imports as `mount-component-target.fixture`
export const mountComponentTarget: IMountComponent = (component, props) =>
  mountVueComponent(9_980 + ++mounts, component, props);

export function mountVueComponent(
  rootTag: number,
  component: unknown,
  props: Record<string, unknown>,
): IMountedComponent {
  if (!isComponent(component)) throw new Error('not a Vue component');
  const Inner = component;
  const held = reactive({ ...props });
  mount(rootTag, defineComponent({ setup: () => () => h(Inner, { ...held }) }));
  return {
    // A key the call leaves out is cleared, as a parent re-render without it would
    setProps: next => {
      for (const key of Object.keys(held)) Reflect.deleteProperty(held, key);
      Object.assign(held, next);
    },
    unmount: () => unmount(rootTag),
  };
}
