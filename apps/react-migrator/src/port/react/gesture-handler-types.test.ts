import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('retargets local responder callbacks passed conditionally to a host view in React', () => {
  const port = portSource(
    'react-local-responder-callbacks',
    {
      'index.tsx': `
      import { useCallback, type PropsWithChildren } from 'react';
      import { View, type GestureResponderEvent } from 'react-native';
      export function Interceptor({
        enabled,
        children,
      }: PropsWithChildren<{ enabled: boolean }>) {
        const handleStart = useCallback((event: GestureResponderEvent) => {
          return Boolean(event.target);
        }, []);
        const handleRelease = useCallback((event: GestureResponderEvent) => {
          void event.target;
        }, []);
        return (
          <View
            onStartShouldSetResponder={enabled ? handleStart : undefined}
            onResponderRelease={enabled ? handleRelease : undefined}
          >
            {children}
          </View>
        );
      }`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('omits host ref from ViewProps when an extending interface declares its own ref in React', () => {
  const port = portSource(
    'react-view-props-ref-override',
    {
      'index.tsx': `
      import React from 'react';
      import type { HostComponent, ViewProps } from 'react-native';
      const NativeButton = 'NativeButton' as unknown as HostComponent<ButtonProps>;
      export interface ButtonProps extends ViewProps {
        children?: React.ReactNode;
        ref?: React.Ref<React.ComponentRef<typeof NativeButton>> | undefined;
        enabled?: boolean | undefined;
      }
      export const Button = (props: ButtonProps) => <NativeButton {...props} />;`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('drops RN component-type generic from Animated.createAnimatedComponent in React', () => {
  const port = portSource(
    'react-animated-component-type-arg',
    {
      'index.tsx': `
      import React from 'react';
      import { Animated, View, type ViewStyle } from 'react-native';
      type InnerProps = {
        style?: ViewStyle | undefined;
        children?: React.ReactNode;
      };
      class InnerButton extends React.Component<InnerProps> {
        override render() {
          return <View style={this.props.style}>{this.props.children}</View>;
        }
      }
      export const AnimatedInnerButton =
        Animated.createAnimatedComponent<typeof InnerButton>(InnerButton);`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('keeps renderScrollComponent compatible with RN ScrollViewProps wrappers in React', () => {
  const port = portSource(
    'react-flatlist-render-scroll-component',
    {
      'index.tsx': `
      import React, { type ComponentType, type PropsWithChildren } from 'react';
      import {
        FlatList as RNFlatList,
        ScrollView as RNScrollView,
        type FlatListProps as RNFlatListProps,
        type ScrollViewProps as RNScrollViewProps,
      } from 'react-native';
      declare function createNativeWrapper<P>(
        Component: ComponentType<P>,
      ): ComponentType<P & { waitFor?: unknown[] }>;
      const GHScrollView = createNativeWrapper<PropsWithChildren<RNScrollViewProps>>(RNScrollView);
      export const WrappedScrollView = (
        props: RNScrollViewProps & {
          waitFor?: unknown[];
          ref?: React.Ref<React.ComponentRef<typeof RNScrollView> | null>;
        },
      ) => <GHScrollView {...props} />;
      export const WrappedFlatList = <ItemT,>(
        props: PropsWithChildren<Omit<RNFlatListProps<ItemT>, 'renderScrollComponent'>>,
      ) => (
        <RNFlatList
          {...props}
          renderScrollComponent={scrollProps => (
            <WrappedScrollView
              {...{
                ...scrollProps,
                waitFor: [],
              }}
            />
          )}
        />
      );`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('retypes ComponentRef of a local HostComponent assertion in React', () => {
  const port = portSource(
    'react-local-host-component-ref',
    {
      'specs/ButtonNativeComponent.ts': `
      import { codegenNativeComponent, type ViewProps } from 'react-native';
      export default codegenNativeComponent<ViewProps>('ButtonNativeComponent');`,
      'Button.tsx': `
      import React from 'react';
      import type { HostComponent, ViewProps } from 'react-native';
      import ButtonNativeComponent from './specs/ButtonNativeComponent';
      export interface ButtonProps extends ViewProps {
        ref?: React.Ref<React.ComponentRef<typeof NativeButton>> | undefined;
      }
      export const NativeButton = ButtonNativeComponent as HostComponent<ButtonProps>;`,
      'index.tsx': `
      import React from 'react';
      import type { View } from 'react-native';
      import ButtonNativeComponent from './specs/ButtonNativeComponent';
      import type { ButtonProps } from './Button';
      export const Touchable = (props: ButtonProps) => (
        <ButtonNativeComponent {...props} />
      );
      export const Wrapper = ({ ref }: { ref?: React.Ref<View> }) => (
        <Touchable ref={ref} />
      );`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('wraps lowered native view strings passed to createAnimatedComponent in React', () => {
  const port = portSource(
    'react-create-animated-native-view',
    {
      'specs/DetectorNativeComponent.ts': `
      import { codegenNativeComponent, type ViewProps } from 'react-native';
      export default codegenNativeComponent<ViewProps>('DetectorNativeComponent');`,
      'HostDetector.tsx': `
      import DetectorNativeComponent from './specs/DetectorNativeComponent';
      export default DetectorNativeComponent;`,
      'index.tsx': `
      import React, { type ComponentClass, type ComponentType } from 'react';
      import type { ViewProps } from 'react-native';
      import HostDetector from './HostDetector';
      declare const Reanimated: {
        default: {
          createAnimatedComponent<P extends object>(
            component: ComponentType<P>,
          ): ComponentClass<P>;
        };
      };
      function LeanDetector(props: ViewProps) {
        return <HostDetector {...props} />;
      }
      export const ReanimatedDetector = true
        ? LeanDetector
        : Reanimated.default.createAnimatedComponent(HostDetector);`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('retypes ComponentRef of an imported HostComponent assertion in React', () => {
  const port = portSource(
    'react-imported-host-component-ref',
    {
      'specs/ButtonNativeComponent.ts': `
      import { codegenNativeComponent, type ViewProps } from 'react-native';
      export default codegenNativeComponent<ViewProps>('ButtonNativeComponent');`,
      'Button.tsx': `
      import React from 'react';
      import type { HostComponent, ViewProps } from 'react-native';
      import ButtonNativeComponent from './specs/ButtonNativeComponent';
      export interface ButtonProps extends ViewProps {
        ref?: React.Ref<React.ComponentRef<typeof ButtonComponent>> | undefined;
        enabled?: boolean | undefined;
      }
      export const ButtonComponent = ButtonNativeComponent as HostComponent<ButtonProps>;
      export default ButtonComponent;`,
      'props.ts': `
      import type React from 'react';
      import type ButtonComponent from './Button';
      import type { ButtonProps } from './Button';
      type WrapperProps<T> = { ref?: React.Ref<T> | undefined };
      export interface RawButtonProps
        extends Omit<ButtonProps, 'enabled'>,
          WrapperProps<React.ComponentRef<typeof ButtonComponent>> {}`,
      'index.tsx': `
      import React, { type ComponentType } from 'react';
      import ButtonComponent from './Button';
      import type { RawButtonProps } from './props';
      declare function createNativeWrapper<T, P>(
        Component: ComponentType<P>,
      ): ComponentType<P & { ref?: React.Ref<T> | undefined }>;
      const RawButtonInner = createNativeWrapper<
        React.ComponentRef<typeof ButtonComponent>,
        RawButtonProps
      >(ButtonComponent as ComponentType<RawButtonProps>);
      export const RawButton = (props: RawButtonProps) => (
        <RawButtonInner {...props} />
      );`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('wraps lowered native view strings passed to optional-chained createAnimatedComponent in React', () => {
  const port = portSource(
    'react-optional-create-animated-native-view',
    {
      'specs/DetectorNativeComponent.ts': `
      import { codegenNativeComponent, type ViewProps } from 'react-native';
      export default codegenNativeComponent<ViewProps>('DetectorNativeComponent');`,
      'HostDetector.tsx': `
      import DetectorNativeComponent from './specs/DetectorNativeComponent';
      export default DetectorNativeComponent;`,
      'index.tsx': `
      import React, { type ComponentClass, type ComponentType } from 'react';
      import type { ViewProps } from 'react-native';
      import HostDetector from './HostDetector';
      declare const Reanimated:
        | {
            default: {
              createAnimatedComponent<P extends object>(
                component: ComponentType<P>,
              ): ComponentClass<P>;
            };
          }
        | undefined;
      function LeanDetector(props: ViewProps) {
        return <HostDetector {...props} />;
      }
      export const ReanimatedDetector = true
        ? LeanDetector
        : Reanimated?.default.createAnimatedComponent(HostDetector);`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});
