import '../slow-compile.fixture';
import { expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

it('types TNF style and Animated.View / createAnimatedComponent on solid', () => {
  const port = portSource(
    'solid-tnf-style-animated-view',
    {
      'index.tsx': `
      import { Animated, TouchableNativeFeedback } from 'react-native';
      import type { Component } from 'solid-js';
      declare const Box: Component<{ style?: unknown }>;
      const AnimatedBox = Animated.createAnimatedComponent(Box);
      export function ExtenderLike({ opacity, transparent }: { opacity: Animated.Value; transparent: boolean }) {
        const Container = transparent ? Animated.View : AnimatedBox;
        return (
          <TouchableNativeFeedback style={{ padding: 4 }}>
            <Container style={{ opacity }} />
          </TouchableNativeFeedback>
        );
      }`,
    },
    PORT_TARGET.solid,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});

it('types TNF style and Animated.View / createAnimatedComponent on svelte', () => {
  const port = portSource(
    'svelte-tnf-style-animated-view',
    {
      'index.tsx': `
      import { Animated, TouchableNativeFeedback } from 'react-native';
      import type { Component } from 'svelte';
      declare const Box: Component<{ style?: unknown }>;
      const AnimatedBox = Animated.createAnimatedComponent(Box);
      export function ExtenderLike({ opacity, transparent }: { opacity: Animated.Value; transparent: boolean }) {
        const Container = transparent ? Animated.View : AnimatedBox;
        return (
          <TouchableNativeFeedback style={{ padding: 4 }}>
            <Container style={{ opacity }} />
          </TouchableNativeFeedback>
        );
      }`,
    },
    PORT_TARGET.svelte,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
});
