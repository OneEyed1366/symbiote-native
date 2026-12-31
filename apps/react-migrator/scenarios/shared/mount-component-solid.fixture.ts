// Mounts a Solid component in a root of its own, with props a scenario can change
import { createComponent, createRoot } from 'solid-js';
import type { Component } from 'solid-js';
import { createStore, reconcile } from 'solid-js/store';
import type {
  IMountComponent,
  IMountedComponent,
} from './mounted-component.fixture';

type IProps = Record<string, unknown>;

const isComponent = (value: unknown): value is Component<IProps> =>
  typeof value === 'function';

// What a scenario of every target imports as `mount-component-target.fixture`
export const mountComponentTarget: IMountComponent = (component, props) =>
  mountSolidComponent(component, props);

export function mountSolidComponent(
  component: unknown,
  props: IProps,
): IMountedComponent {
  if (!isComponent(component)) throw new Error('not a Solid component');
  const Inner = component;
  const [held, setHeld] = createStore<IProps>({ ...props });
  let disposeRoot: (() => void) | undefined;
  createRoot(dispose => {
    disposeRoot = dispose;
    createComponent(Inner, held);
  });
  return {
    // `reconcile` drops a key the call leaves out, as a parent re-render without it would
    setProps: next => setHeld(reconcile(next)),
    // A root disposed twice would run its cleanups twice
    unmount: () => {
      disposeRoot?.();
      disposeRoot = undefined;
    },
  };
}
