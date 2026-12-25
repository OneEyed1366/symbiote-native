import { act, createElement } from 'react';
import {
  Animated as NativeAnimated,
  mount,
  unmount,
} from '@symbiote-native/react';
import type { ISymbioteNode } from '@symbiote-native/engine';
import { createLiveTree } from '@symbiote-native/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { updateProps } from 'react-native-reanimated/src/updateProps';
import { installWrapperHost } from '../../test-support/wrapper-host';
import {
  recordUpdateWrites,
  type IUpdateWrite,
} from '../../test-support/update-writes';
import { settle, workletOf } from '../../test-support/worklet';
import Animated, {
  createAnimatedComponent,
  createCSSAnimatedComponent,
  useAnimatedStyle,
  useAnimatedProps,
  useSharedValue,
} from './index';
import { Image, Text, View } from './animated';

vi.mock('react-native-reanimated/src/updateProps', () => ({
  updateProps: vi.fn(),
}));

const host = installWrapperHost();
const live = createLiveTree(host.fabric);
const ROOT_TAG = 16_001;
const writes: IUpdateWrite[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  recordUpdateWrites(updateProps, writes);
});

afterEach(() => {
  act(() => unmount(ROOT_TAG));
  vi.useRealTimers();
});

describe('Animated.View, Text and Image', () => {
  it('are the host tags themselves, with no component in between', () => {
    expect([View, Text, Image]).toEqual(['view', 'text', 'image']);
  });

  it('are reachable from the default export too', () => {
    expect(Animated.View).toBe(View);
    expect(Animated.createAnimatedComponent).toBe(createAnimatedComponent);
  });

  it('createAnimatedComponent hands back the very component it was given', () => {
    const component = () => null;

    expect(createAnimatedComponent(component)).toBe(component);
  });

  it('createCSSAnimatedComponent hands the component back too', () => {
    const component = () => null;

    expect(createCSSAnimatedComponent(component)).toBe(component);
  });
});

describe('a wrapped native view with animated props', () => {
  it('forwards a nested Animated ref and animated props to the host', async () => {
    const values: { value: number }[] = [];
    const nodes: ISymbioteNode[] = [];
    const NativeView = (props: object) => createElement('view', props);
    const Wrapped = createAnimatedComponent(
      NativeAnimated.createAnimatedComponent(NativeView),
    );
    function Screen() {
      const opacity = useSharedValue(0.4);
      values.push(opacity);
      const animatedProps = useAnimatedProps(
        workletOf(() => ({ opacity: opacity.value }), [opacity], 63),
      );
      return createElement(Wrapped, {
        animatedProps,
        ref: (node: ISymbioteNode | null) => {
          if (node) nodes.push(node);
        },
      });
    }
    act(() => mount(ROOT_TAG, createElement(Screen)));
    await settle();
    const node = nodes[0];
    if (!node) throw new Error('the view did not mount');
    expect(live.nodeOf(node).payload.opacity).toBe(0.4);
    writes.length = 0;
    values[0].value = 0.7;
    await settle();
    expect(writes.map(write => write.updates)).toEqual([{ opacity: 0.7 }]);
  });

  it.each([true, false])(
    'delivers conditional animated props to the host when wrapped is %s',
    async isWrapped => {
      const values: { value: number }[] = [];
      const nodes: ISymbioteNode[] = [];
      const NativeView = (props: object) => createElement('view', props);
      const Wrapped = isWrapped
        ? createAnimatedComponent(NativeView)
        : NativeView;
      function Screen() {
        const opacity = useSharedValue(0.3);
        values.push(opacity);
        const animatedProps = useAnimatedProps(
          workletOf(() => ({ opacity: opacity.value }), [opacity], 64),
        );
        return createElement(Wrapped, {
          animatedProps,
          ref: (node: ISymbioteNode | null) => {
            if (node) nodes.push(node);
          },
        });
      }
      act(() => mount(ROOT_TAG, createElement(Screen)));
      await settle();
      const node = nodes[0];
      if (!node) throw new Error('the view did not mount');
      expect(live.nodeOf(node).payload.opacity).toBe(0.3);
      writes.length = 0;
      values[0].value = 0.9;
      await settle();
      expect(writes.map(write => write.updates)).toEqual([{ opacity: 0.9 }]);
    },
  );

  it('commits the initial props and sends later updates to the mounted node', async () => {
    const values: { value: number }[] = [];
    const nodes: ISymbioteNode[] = [];
    const NativeView = (props: object) => createElement('view', props);
    const Wrapped = createAnimatedComponent(NativeView);
    function Screen() {
      const opacity = useSharedValue(0.5);
      values.push(opacity);
      const animatedProps = useAnimatedProps(
        workletOf(() => ({ opacity: opacity.value }), [opacity], 62),
      );
      return createElement(Wrapped, {
        animatedProps,
        ref: (node: ISymbioteNode | null) => {
          if (node) nodes.push(node);
        },
      });
    }
    act(() => mount(ROOT_TAG, createElement(Screen)));
    await settle();
    const node = nodes[0];
    if (!node) throw new Error('the view did not mount');
    expect(live.nodeOf(node).payload.opacity).toBe(0.5);
    writes.length = 0;
    values[0].value = 0.2;
    await settle();
    expect(writes.map(write => write.updates)).toEqual([{ opacity: 0.2 }]);
  });
});

describe('an Animated.View with an animated style', () => {
  it('shows the starting values and is then driven by the UI side', async () => {
    const shared: { value: number }[] = [];
    const nodes: ISymbioteNode[] = [];
    function Screen() {
      const opacity = useSharedValue(0.5);
      shared.push(opacity);
      const style = useAnimatedStyle(
        workletOf(() => ({ opacity: opacity.value }), [opacity], 61),
      );
      return createElement(Animated.View, {
        style: [{ width: 10 }, style],
        ref: (instance: ISymbioteNode | null) => {
          if (instance) nodes.push(instance);
        },
      });
    }

    act(() => mount(ROOT_TAG, createElement(Screen)));
    await settle();
    const node = nodes.at(0);
    if (node === undefined) throw new Error('the view did not mount');
    expect(live.nodeOf(node).payload.opacity).toBe(0.5);
    writes.length = 0;

    const opacity = shared.at(0);
    if (opacity === undefined) throw new Error('the screen did not render');
    opacity.value = 0.2;
    await settle();

    expect(writes.map(write => write.updates)).toEqual([{ opacity: 0.2 }]);
  });
});
