// JS behavior for Solid's Animated wrap
// Native-driver coverage lives in `animated-native-driver.test.tsx`

import { createSignal, type Component } from 'solid-js';
import type { JSX } from '../../jsx-runtime';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createLiveTree,
  installRecordingFabric,
  type ILiveNode,
} from '@symbiote-native/test-utils';
import { isSymbioteNode } from '@symbiote-native/engine';
import { mount, unmount } from '../../render';
import { Animated } from './index';
import { createAnimatedComponent } from './create-animated-component';

const ROOT_TAG = 613;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);

// The surface commits on a microtask (requestCommit), so every assertion waits one macrotask.
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

beforeEach(() => fabric.reset());
afterEach(() => unmount(ROOT_TAG));

// The app's own view sits under the synthetic box-none AppContainer root.
function appView(): ILiveNode {
  return live.nodeOf(live.appRoot()).children[0];
}

describe('Solid createAnimatedComponent', () => {
  it('reduces an animated prop to a concrete value on first paint', async () => {
    const opacity = new Animated.Value(0.25);
    mount(ROOT_TAG, () => <view style={{ opacity }} />);
    await tick();

    // A live AnimatedValue reaching Fabric would serialize as an object and paint nothing.
    expect(appView().payload.opacity).toBe(0.25);
  });

  it('drives a frame through the leaf without rebuilding the subtree', async () => {
    const opacity = new Animated.Value(0);
    mount(ROOT_TAG, () => (
      <view style={{ opacity }}>
        <text>label</text>
      </view>
    ));
    await tick();

    // The one headless-observable difference between "updates a leaf" and "replaces the subtree".
    // Solid's `insert` REPLACES, so a wrap that let the animated value into the reactive graph
    // would recreate the child on every frame — invisible to any assertion about the value itself.
    const handleAtMount = appView().handle;
    opacity.setValue(1);
    await tick();

    expect(appView().handle).toBe(handleAtMount);
    expect(appView().payload.opacity).toBe(1);
  });

  it('clears a prop that VANISHES from a spread bag', async () => {
    // A dynamic spread can lose keys; a keyed JSX attribute cannot
    // The narrow base keeps this assertion on the wrapper's removal path
    const Bare = (props: Record<string, unknown>): JSX.Element => (
      <view {...props} />
    );
    const AnimatedBare = createAnimatedComponent(Bare);

    const [carry, setCarry] = createSignal(true);
    const spreadBag = (): Record<string, unknown> =>
      carry() ? { testID: 'before' } : {};
    mount(ROOT_TAG, () => <AnimatedBare {...spreadBag()} />);
    await tick();
    expect(appView().payload.testID).toBe('before');

    setCarry(false);
    await tick();
    // Solid `spread` has no removal pass, so a missed diff keeps `before`
    expect(Object.hasOwn(appView().payload, 'testID')).toBe(false);
  });

  it('gives the caller the base instance and the leaf the resolved host node', async () => {
    let received: unknown = null;
    mount(ROOT_TAG, () => (
      <view
        ref={(instance: unknown) => {
          received = instance;
        }}
      />
    ));
    await tick();

    // Compare node identity: recording Fabric assigns `NO_TAG` to every node
    expect(isSymbioteNode(received)).toBe(true);
    expect(received).toBe(appView().handle);
  });

  // String bases need `createElement` + `spread`, not `createComponent`
  // Props, children, and ref are separate `spread` paths, so check all three
  it('preserves the base component props in the wrapped component type', () => {
    type INativeProps = {
      style?: unknown;
      children?: JSX.Element;
      testID?: string;
    };
    const Native = (_props: INativeProps): JSX.Element => null;

    const Wrapped: Component<INativeProps> = createAnimatedComponent(Native);

    expect(Wrapped).toBeTypeOf('function');
  });

  it('accepts a TAG as its base, not only a component', async () => {
    const opacity = new Animated.Value(0.4);
    const AnimatedTag = createAnimatedComponent('symbiote-view');

    let received: unknown = null;
    mount(ROOT_TAG, () => (
      <AnimatedTag
        style={{ opacity }}
        testID="tag-base"
        ref={(instance: unknown) => {
          received = instance;
        }}
      >
        <view testID="tag-child" />
      </AnimatedTag>
    ));
    await tick();

    // The animated node was reduced to a number, so the wrap's own bag ran on the tag path.
    expect(appView().payload.opacity).toBe(0.4);
    expect(appView().payload.testID).toBe('tag-base');
    expect(appView().children[0].payload.testID).toBe('tag-child');
    expect(isSymbioteNode(received)).toBe(true);
    expect(received).toBe(appView().handle);
  });
});
