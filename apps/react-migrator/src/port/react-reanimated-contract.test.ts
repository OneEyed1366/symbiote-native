import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

function check(name: string, source: string): string[] {
  const port = portSource(name, { 'index.tsx': source }, PORT_TARGET.react);
  return typecheckPort(port.outDir, PORT_TARGET.react);
}

describe('React Reanimated port contracts', () => {
  it('keeps an animated ref compatible across module boundaries', () => {
    const port = portSource(
      'react-animated-ref-contract',
      {
        'index.ts': `import { useAnimatedRef } from 'react-native-reanimated';
        import type Reanimated from 'react-native-reanimated';
        import { useScroll } from './scroll';
        export function usePanel() { return useScroll(useAnimatedRef<Reanimated.ScrollView>()); }`,
        'scroll.ts': `import type { AnimatedRef } from 'react-native-reanimated';
        import type Reanimated from 'react-native-reanimated';
        export function useScroll(ref: AnimatedRef<Reanimated.ScrollView>) { return ref.current; }`,
      },
      PORT_TARGET.react,
    );
    expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('allows the default scroll view wherever its upstream component type is accepted', () => {
    expect(
      check(
        'react-animated-scroll-contract',
        `
      import React from 'react';
      import Reanimated from 'react-native-reanimated';
      type Props = React.ComponentProps<typeof Reanimated.ScrollView>;
      type ScrollComponent = React.ForwardRefExoticComponent<Props & React.RefAttributes<Reanimated.ScrollView>>;
      export const props: Props = { ref: () => undefined };
      export function Screen({ component = Reanimated.ScrollView }: { component?: ScrollComponent }) {
        const Scroll = component;
        return <Scroll />;
      }
    `,
      ),
    ).toEqual([]);
  });

  it('accepts the upstream ScrollViewWithBottomPadding component contract', () => {
    const source = readFileSync(
      join(
        import.meta.dirname,
        '../../node_modules/react-native-keyboard-controller/src/components/ScrollViewWithBottomPadding/index.tsx',
      ),
      'utf8',
    );
    const contract = source.match(
      /type AnimatedScrollViewProps =[\s\S]*?export type ScrollViewContentInsets/,
    );
    if (!contract) throw new Error('upstream scroll contract not found');
    const types = contract[0].replace(
      'export type ScrollViewContentInsets',
      '',
    );
    expect(
      check(
        'react-upstream-animated-scroll',
        `
      import React from 'react';
      import Reanimated from 'react-native-reanimated';
      ${types}
      type ExtractProps<T> = T extends React.ForwardRefExoticComponent<infer P> ? P : never;
      type ActualProps = ExtractProps<typeof Reanimated.ScrollView>;
      declare const actual: ActualProps;
      declare const extracted: AnimatedScrollViewProps;
      export const fromActual: AnimatedScrollViewProps = actual;
      export const fromExtracted: ActualProps = extracted;
      export function Screen({ component = Reanimated.ScrollView }: { component?: AnimatedScrollViewComponent }) {
        const Scroll = component;
        return <Scroll />;
      }
    `,
      ),
    ).toEqual([]);
  });

  it('leaves a foreign ComponentProps type untouched', () => {
    const port = portSource(
      'react-foreign-component-props',
      {
        'index.ts': `import type Reanimated from 'react-native-reanimated';
        import type * as Other from './other';
        export type Props = Other.ComponentProps<typeof Reanimated.ScrollView>;`,
        'other.ts': 'export type ComponentProps<T> = { wrapped: T };',
      },
      PORT_TARGET.react,
    );
    const code = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(code).toMatch(
      /Other\.ComponentProps<typeof Reanimated\.ScrollView>/,
    );
    expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('keeps a nested animated native view ref compatible with its host', () => {
    const port = portSource(
      'react-nested-animated-native-ref',
      {
        'specs/KeyboardNativeComponent.ts': `import { codegenNativeComponent, type ViewProps } from 'react-native';
          export default codegenNativeComponent<ViewProps>('KeyboardNativeComponent');`,
        'bindings.ts': `import type React from 'react';
          import type { KeyboardControllerProps } from './types';
          const NativeView = require('./specs/KeyboardNativeComponent');
          export const KeyboardControllerView: React.FC<KeyboardControllerProps> = NativeView.default;`,
        'types.ts': `import type React from 'react';
          import type { ViewProps } from 'react-native';
          export type KeyboardControllerProps = { ref?: React.Ref<React.Component<KeyboardControllerProps>>; enabled?: boolean } & ViewProps;`,
        'index.tsx': `import React, { useRef } from 'react';
          import { Animated } from 'react-native';
          import Reanimated from 'react-native-reanimated';
          import { KeyboardControllerView } from './bindings';
          import type { KeyboardControllerProps } from './types';
          const View = Reanimated.createAnimatedComponent(Animated.createAnimatedComponent(KeyboardControllerView));
          class RealClass extends React.Component<{ value: number }> { render() { return null; } }
          export function Screen() {
            const ref = useRef<React.Component<KeyboardControllerProps>>(null);
            const classRef = useRef<RealClass>(null);
            return <><View ref={ref} enabled /><RealClass ref={classRef} value={1} /></>;
          }`,
      },
      PORT_TARGET.react,
    );
    expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
  });

  it('allows animated props on a wrapped native view', () => {
    expect(
      check(
        'react-animated-component-contract',
        `
      import React from 'react';
      import type { ViewProps } from 'react-native';
      import Reanimated, { useAnimatedProps } from 'react-native-reanimated';
      declare const NativeView: React.FC<ViewProps>;
      const AnimatedView = Reanimated.createAnimatedComponent(NativeView);
      export function Screen() {
        const animatedProps = useAnimatedProps(() => ({ opacity: 1 }));
        return <AnimatedView animatedProps={animatedProps} />;
      }
    `,
      ),
    ).toEqual([]);
  });
});
