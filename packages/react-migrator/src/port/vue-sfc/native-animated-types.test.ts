import { expect, it } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck.ts';
import { portSource } from '../rules-harness.ts';
import { PORT_TARGET } from '../targets.ts';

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
