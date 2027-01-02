import '../slow-compile.fixture';
import { expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

it('uses the declared wide prop contract of a native binding inside createAnimatedComponent', () => {
  const port = portSource(
    'vue-tsx-wide-native-binding',
    {
      'specs/ClippingNativeComponent.ts': `
      import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
      import type { ViewProps } from 'react-native';
      export interface NativeProps extends ViewProps {
        contentInsetBottom: number;
        contentInsetTop: number;
      }
      export default codegenNativeComponent<NativeProps>('ClippingView');`,
      'types.ts': `
      import type { ViewProps } from 'react-native';
      export type WideProps = ViewProps & { children?: unknown };`,
      'bindings.ts': `
      import type React from 'react';
      import type { WideProps } from './types';
      export const ClippingView: React.FC<WideProps> = require('./specs/ClippingNativeComponent').default;`,
      'index.tsx': `
      import Motion from 'react-native-reanimated';
      import { ClippingView } from './bindings';
      const AnimatedClipping = Motion.createAnimatedComponent(ClippingView);
      export function Wrapper() {
        return <AnimatedClipping style={{ flex: 1 }} />;
      }`,
    },
    PORT_TARGET.vueTsx,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.vueTsx)).toEqual([]);
});

it('keeps the Solid refreshControl contract on an animated scroll override', () => {
  const port = portSource(
    'solid-animated-scroll-refresh',
    {
      'index.tsx': `
      import type React from 'react';
      import type { ScrollViewProps } from 'react-native';
      import type Motion from 'react-native-reanimated';
      type AnimatedScrollViewProps = React.ComponentProps<typeof Motion.ScrollView>;
      export type AnimatedScrollViewComponent = React.ForwardRefExoticComponent<AnimatedScrollViewProps & React.RefAttributes<Motion.ScrollView>>;
      type Inputs = { ScrollViewComponent: AnimatedScrollViewComponent } & ScrollViewProps;
      export function Wrapper({ ScrollViewComponent, ...rest }: Inputs) {
        return <ScrollViewComponent {...rest} />;
      }`,
    },
    PORT_TARGET.solid,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});
