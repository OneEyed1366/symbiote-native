import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

it.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
  'uses the adapter scroll component when the caller omits an override in %s',
  target => {
    const run = portSource(
      `animated-scroll-default/${target}`,
      {
        'index.tsx': `
          import Motion from 'react-native-reanimated';
          import { View } from 'react-native';
          export function Panel({ Scroll = Motion.ScrollView }: { Scroll?: typeof Motion.ScrollView }) {
            return <View><Scroll testID="active" /></View>;
          }`,
      },
      target,
    );
    expect(statusOf(run, 'Panel')).toBe('ported');
    const adapter = target === PORT_TARGET.vueSfc ? 'vue' : 'svelte';
    const file = join(run.outDir, `Panel.${adapter}`);
    const code = readFileSync(file, 'utf8');
    expect(code).toContain(`@symbiote-native/reanimated/${adapter}`);
    expect(typecheckPort(run.outDir, target)).toEqual([]);
  },
);

it.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
  'loads animated state from the active adapter in %s',
  target => {
    const run = portSource(
      `animated-scroll-state/${target}`,
      {
        'index.tsx': `
          import { useSharedValue as useOffset, useAnimatedRef, clamp } from 'react-native-reanimated';
          import { View } from 'react-native';
          export function Panel() {
            const offset = useOffset(clamp(1, 0, 2));
            const handle = useAnimatedRef();
            return <View testID={String(offset.value)} accessible={!!handle} />;
          }`,
      },
      target,
    );
    expect(statusOf(run, 'Panel')).toBe('ported');
    const adapter = target === PORT_TARGET.vueSfc ? 'vue' : 'svelte';
    const code = readFileSync(join(run.outDir, `Panel.${adapter}`), 'utf8');
    expect(code).not.toMatch(/from ['"]react-native-reanimated['"]/);
    expect(code).toContain(`@symbiote-native/reanimated/${adapter}`);
    expect(typecheckPort(run.outDir, target)).toEqual([]);
  },
);

it.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
  'accepts a later layout in a shared value initialized to null in %s',
  target => {
    const port = portSource(
      `animated-null-layout/${target}`,
      {
        'index.tsx': `
          import { useSharedValue as useLayout } from 'react-native-reanimated';
          import { View } from 'react-native';
          export function Panel() {
            const layout = useLayout<{ height: number } | null>(null);
            const update = () => { layout.value = { height: 42 }; };
            return <View onLayout={update} />;
          }`,
      },
      target,
    );
    expect(statusOf(port, 'Panel')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

const source = `
  import React from 'react';
  import Motion from 'react-native-reanimated';
  type AnimatedScrollViewProps = React.ComponentProps<typeof Motion.ScrollView>;
  export type AnimatedScrollViewComponent = React.ForwardRefExoticComponent<
    AnimatedScrollViewProps & React.RefAttributes<Motion.ScrollView>
  >;
  export type Inputs = AnimatedScrollViewProps & React.RefAttributes<Motion.ScrollView>;
`;

it.each([PORT_TARGET.vueSfc, PORT_TARGET.solid, PORT_TARGET.svelte])(
  'accepts the adapter animated scroll view as the default override on %s',
  target => {
    const run = portSource(
      `scroll-override-default-${target}`,
      {
        'index.ts': `${source}
          export function defaultScroll(override?: AnimatedScrollViewComponent): AnimatedScrollViewComponent {
            return override ?? Motion.ScrollView;
          }`,
      },
      target,
    );
    expect(typecheckPort(run.outDir, target)).toEqual([]);
  },
);

it.each(Object.values(PORT_TARGET))(
  'keeps the external scroll type when the same default import supplies a runtime value on %s',
  target => {
    const run = portSource(
      `scroll-mixed-${target}`,
      {
        'index.ts': `${source}\nexport const DefaultScroll = Motion.ScrollView;`,
      },
      target,
    );
    expect(statusOf(run, 'DefaultScroll')).toBe('ported');
    expect(typecheckPort(run.outDir, target)).toEqual([]);
  },
);

it('refuses a scroll handle from an unrelated module', () => {
  const run = portSource('foreign-scroll-ref', {
    'index.ts': source.replace('react-native-reanimated', 'other-motion'),
  });
  expect(statusOf(run, 'AnimatedScrollViewComponent')).toBe(
    'React RefAttributes in a module type has no target ref contract',
  );
  expect(statusOf(run, 'AnimatedScrollViewProps')).toBe(
    'React API React has no rule',
  );
});

it.each(Object.values(PORT_TARGET))(
  'keeps animated scroll props and the external scroll handle on %s',
  target => {
    const run = portSource(
      `scroll-ref-${target}`,
      { 'index.ts': source },
      target,
    );
    writeFileSync(
      join(run.outDir, 'consumer.ts'),
      `import type { AnimatedScrollViewComponent, Inputs } from './index';
       import type Motion from 'react-native-reanimated';
       import type { SharedValue } from 'react-native-reanimated';
       declare const offset: SharedValue<number>;
       declare const handle: Motion.ScrollView;
       export type Overrides = { ScrollViewComponent?: AnimatedScrollViewComponent };
       export const props: Inputs = { horizontal: true, scrollViewOffset: offset, ref: { current: handle } };
       // @ts-expect-error The offset must be a shared value
       export const badOffset: Inputs = { scrollViewOffset: 1 };
       // @ts-expect-error The handle must support scrolling
       export const badRef: Inputs = { ref: { current: 1 } };`,
    );
    expect(statusOf(run, 'AnimatedScrollViewComponent')).toBe('ported');
    expect(statusOf(run, 'AnimatedScrollViewProps')).toBe('ported');
    expect(typecheckPort(run.outDir, target)).toEqual([]);
  },
);
