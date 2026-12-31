import '../slow-compile.fixture';
import { h, nextTick, shallowRef, type Component } from '@vue/runtime-core';
import type { ISymbioteNode } from '@symbiote-native/engine';
import { claimAnimatedStyleHandles } from '../../../reanimated/src/core/handle-binding';
import { useAnimatedStyle } from '../../../reanimated/src/vue/composables/use-animated-style';
import { useSharedValue } from '../../../reanimated/src/vue/composables/use-shared-value';
import { installWrapperHost } from '../../../reanimated/test-support/wrapper-host';
import {
  recordUpdateWrites,
  type IUpdateWrite,
} from '../../../reanimated/test-support/update-writes';
import { settle, workletOf } from '../../../reanimated/test-support/worklet';
import { updateProps } from 'react-native-reanimated/src/updateProps';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { expect, it, onTestFinished, vi } from 'vitest';
import { portSource, statusOf } from './rules-harness';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './targets';

// Reanimated's JS modules read `react-native` and `react-native-worklets` at module scope;
// this test runs in the `default` vitest project without `REANIMATED_ALIAS`
vi.mock(
  'react-native',
  () => import('../../../reanimated/test-support/react-native'),
);
vi.mock(
  'react-native-worklets',
  () => import('react-native-worklets/src/mock'),
);
// The real module pulls react-native's JSX sources, which the test runner does not transform
vi.mock('react-native-reanimated/src/updateProps', () => ({
  updateProps: vi.fn(),
}));

const source = `
import { Animated as Motion } from 'react-native';
export const opacity = new Motion.Value(0);
export function Underlay() {
  return <Motion.View testID="underlay" style={[{ opacity }]} />;
}`;

it('updates the generated underlay when its animated value changes', async () => {
  const run = portSource('animated-underlay', { 'index.tsx': source });
  expect(statusOf(run, 'Underlay')).toBe('ported');
  const {
    Underlay,
    opacity,
  }: {
    Underlay: Component;
    opacity: { setValue(value: number): void };
  } = await import(/* @vite-ignore */ `${run.outDir}/index.ts`);
  const live = createLiveTree(installRecordingFabric());
  const root = 91_821;
  const current = () =>
    live.findLive(live.appRoot(), node => node.payload.testID === 'underlay')
      ?.payload.opacity;
  mount(root, Underlay);
  try {
    await nextTick();
    expect(current()).toBe(0);
    opacity.setValue(0.7);
    await Promise.resolve();
    expect(current()).toBe(0.7);
  } finally {
    unmount(root);
  }
});

it.each(Object.values(PORT_TARGET))(
  'ports an animated underlay to %s',
  target => {
    const run = portSource(
      `animated-${target}`,
      { 'index.tsx': source },
      target,
    );
    expect(statusOf(run, 'Underlay')).toBe('ported');
  },
);

const sticky = `
import { forwardRef } from 'react';
import type { View } from 'react-native';
import Motion from 'react-native-reanimated';
export const Sticky = forwardRef<View, { style: object; children?: React.ReactNode }>(
  ({ children, style }, ref) => (
    <Motion.View testID="sticky" ref={ref} style={[{ width: 20 }, style]}>
      {children}
    </Motion.View>
  ),
);`;

it('accepts adapter layout and style props on a React Reanimated view', () => {
  const run = portSource(
    'react-animated-layout',
    {
      'index.tsx': `
      import Motion from 'react-native-reanimated';
      import type { ViewProps } from 'react-native';
      export function Sticky({ style, onLayout }: ViewProps) {
        return <Motion.View style={style} onLayout={onLayout} />;
      }`,
    },
    PORT_TARGET.react,
  );
  expect(statusOf(run, 'Sticky')).toBe('ported');
  expect(typecheckPort(run.outDir, PORT_TARGET.react)).toEqual([]);
});

it('binds a Reanimated style to the forwarded host and keeps its children on updates', async () => {
  const run = portSource('animated-sticky', { 'index.tsx': sticky });
  expect(statusOf(run, 'Sticky')).toBe('ported');
  const { Sticky }: { Sticky: Component } = await import(
    /* @vite-ignore */ `${run.outDir}/index.ts`
  );
  onTestFinished(claimAnimatedStyleHandles());
  vi.useFakeTimers();
  onTestFinished(() => vi.useRealTimers());
  const writes: IUpdateWrite[] = [];
  recordUpdateWrites(updateProps, writes);
  const shared: { value: number }[] = [];
  const instance = shallowRef<{ $el: ISymbioteNode } | null>(null);
  const live = createLiveTree(installWrapperHost().fabric);
  const root = 91_823;
  mount(root, {
    setup() {
      const opacity = useSharedValue(0.4);
      shared.push(opacity);
      const style = useAnimatedStyle(
        workletOf(() => ({ opacity: opacity.value }), [opacity], 61),
      );
      return () =>
        h(Sticky, { ref: instance, style }, () =>
          h('view', { testID: 'child' }),
        );
    },
  });
  try {
    await nextTick();
    await settle();
    const current = () =>
      live.findLive(live.appRoot(), node => node.payload.testID === 'sticky');
    expect(current()?.payload).toMatchObject({ width: 20, opacity: 0.4 });
    instance.value?.$el.setNativeProps({ nativeID: 'forwarded' });
    writes.length = 0;
    const opacity = shared.at(0);
    if (opacity === undefined) throw new Error('the screen did not render');
    opacity.value = 0.8;
    await settle();
    expect(writes.map(write => write.updates)).toEqual([{ opacity: 0.8 }]);
    expect(current()?.payload.nativeID).toBe('forwarded');
    expect(current()?.children[0]?.payload.testID).toBe('child');
  } finally {
    unmount(root);
  }
  expect(instance.value).toBeNull();
});

it.each([
  ['foreign', `import Animated from 'other-motion';`, 'Animated.View'],
  [
    'shadow',
    `import Animated from 'react-native-reanimated';`,
    'Animated.View',
  ],
  [
    'named',
    `import { Animated } from 'react-native-reanimated';`,
    'Animated.View',
  ],
  [
    'member',
    `import Animated from 'react-native-reanimated';`,
    'Animated.Value',
  ],
  ['local', `const Animated = getViews();`, 'Animated.View'],
  ['other', `import { Animated } from 'react-native';`, 'Animated.Value'],
  ['shadow', `import { Animated } from 'react-native';`, 'Animated.View'],
])('refuses members outside RN animated views (%s)', (name, imports, tag) => {
  const local = name === 'shadow' ? 'const Animated = getViews();' : '';
  const code = `${imports} export function Probe() { ${local} return <${tag} />; }`;
  const run = portSource(`animated-${name}`, { 'index.tsx': code });
  expect(statusOf(run, 'Probe')).toBe('JSX member tag');
});
