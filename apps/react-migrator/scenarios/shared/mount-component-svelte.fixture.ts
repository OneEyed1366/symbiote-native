// Mounts a Svelte component with props a scenario can change, one root for each mount
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import type { Component } from 'svelte';
import Probe from './component-probe.fixture.svelte';
import type {
  IMountComponent,
  IMountedComponent,
} from './mounted-component.fixture';

type IProps = Record<string, unknown>;

const isComponent = (value: unknown): value is Component<IProps> =>
  typeof value === 'function';

let mounts = 0;

// What a scenario of every target imports as `mount-component-target.fixture`
export const mountComponentTarget: IMountComponent = (component, props) =>
  mountSvelteComponent(9_990 + ++mounts, component, props);

export function mountSvelteComponent(
  rootTag: number,
  component: unknown,
  props: IProps,
): IMountedComponent {
  if (!isComponent(component)) throw new Error('not a Svelte component');
  let hold: (next: IProps) => void = () => undefined;
  mount(rootTag, Probe, {
    component,
    initial: props,
    expose: (set: (next: IProps) => void) => {
      hold = set;
    },
  });
  return {
    // The rune holds the whole object, so a key the call leaves out is gone
    setProps: next => hold(next),
    unmount: () => unmount(rootTag),
  };
}
