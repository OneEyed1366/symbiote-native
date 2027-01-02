import '../../slow-compile.fixture';
import { parse } from '@babel/parser';
import { expect, it } from 'vitest';
import { traverse } from '../../babel-runtime.ts';
import { carryLocalRef } from './host-refs.ts';
import { typecheckPort } from '../../oracle/typecheck.ts';
import { portSource, statusOf } from '../rules-harness.ts';
import { PORT_TARGET } from '../targets.ts';

it('keeps a nested animated component ref on the Vue component path', () => {
  const ast = parse(
    `
    const CompAnimated = Reanimated.createAnimatedComponent(Animated.createAnimatedComponent(NativeComp));
    function App() {
      const viewRef = useRef<React.Component<Props>>(null);
      return <CompAnimated ref={viewRef} />;
    }
  `,
    { sourceType: 'module', plugins: ['typescript', 'jsx'] },
  );
  let carried: boolean | undefined;
  traverse(ast, {
    JSXAttribute(path) {
      carried = carryLocalRef(
        path,
        new Set(['viewRef']),
        () => ({ kind: 'component', name: 'CompAnimated' }),
        { adapter: '@symbiote-native/vue' },
      );
    },
  });
  expect(carried).toBe(false);
});

it.each(['ios', 'android'] as const)(
  'typechecks a component ref through nested animated wrappers on vue-tsx for %s',
  platform => {
    const port = portSource(
      `vue-tsx-nested-animated-ref-${platform}`,
      {
        'index.tsx': `
        import * as React from 'react';
        import { useRef } from 'react';
        import { Animated, View } from 'react-native';
        import { NativeComp, type Props } from './native';
        const Reanimated = { createAnimatedComponent: <T,>(component: T) => component };
        const CompAnimated = Reanimated.createAnimatedComponent(Animated.createAnimatedComponent(NativeComp));
        export function App({ register }: { register: (box: unknown) => void }) {
          const viewRef = useRef<React.Component<Props>>(null);
          register(viewRef);
          return <View><View /><CompAnimated ref={viewRef} testID="animated" /></View>;
        }
      `,
        'native.ts': `
        import type { ComponentType } from 'react';
        export type Props = { testID?: string };
        export declare const NativeComp: ComponentType<Props>;
      `,
      },
      PORT_TARGET.vueTsx,
    );
    expect(statusOf(port, 'App')).toBe('ported');
    expect(
      typecheckPort(port.outDir, PORT_TARGET.vueTsx, undefined, { platform }),
    ).toEqual([]);
  },
);

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'retains native props when animating a native component in %s',
  target => {
    const port = portSource(
      `vue-native-animated-${target}`,
      {
        'index.ts': `
        import type { ComponentType } from 'react';
        import { Animated, codegenNativeComponent } from 'react-native';
        export interface Props { handlerTags: number[]; virtualChildren: string[] }
        const Host = codegenNativeComponent<Props>('NativeDetector');
        export const AnimatedHost: ComponentType<Props> = Animated.createAnimatedComponent(Host);
      `,
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
