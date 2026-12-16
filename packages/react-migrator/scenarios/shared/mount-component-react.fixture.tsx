// Mounts a React component with props a scenario can change, one root for each mount
import { createElement, useState } from 'react';
import type { ComponentType, ReactElement } from 'react';
import { mount, unmount } from '@symbiote-native/react';
import type {
  IMountComponent,
  IMountedComponent,
} from './mounted-component.fixture';

type IProps = Record<string, unknown>;

const isComponent = (value: unknown): value is ComponentType<IProps> =>
  typeof value === 'function';

let mounts = 0;

// What a scenario of every target imports as `mount-component-target.fixture`
export const mountComponentTarget: IMountComponent = (component, props) =>
  mountReactComponent(9_970 + ++mounts, component, props);

export function mountReactComponent(
  rootTag: number,
  component: unknown,
  props: IProps,
): IMountedComponent {
  if (!isComponent(component)) throw new Error('not a React component');
  const Inner = component;
  let hold: (next: IProps) => void = () => undefined;
  function Host(): ReactElement {
    const [current, set] = useState<IProps>(props);
    hold = set;
    return createElement(Inner, current);
  }
  mount(rootTag, createElement(Host));
  return {
    // A key the call leaves out is cleared, as a parent re-render without it would
    setProps: next => hold(next),
    unmount: () => unmount(rootTag),
  };
}
