import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('preserves onLayout and style on ported TouchableWithoutFeedbackProps in React', () => {
  const port = portSource(
    'react-touchable-without-feedback-props',
    {
      'index.ts': `
      export { default as TouchableHighlight } from './TouchableHighlight';
      export { default as TouchableNativeFeedback } from './TouchableNativeFeedback';
      export { default as TouchableOpacity } from './TouchableOpacity';`,
      'GenericTouchableProps.ts': `
      import type {
        Insets,
        StyleProp,
        TouchableWithoutFeedbackProps,
        ViewStyle,
      } from 'react-native';
      export interface GenericTouchableProps
        extends Omit<TouchableWithoutFeedbackProps, 'hitSlop'> {
        hitSlop?: Insets | number;
        containerStyle?: StyleProp<ViewStyle>;
      }`,
      'GenericTouchable.tsx': `
      import { Component } from 'react';
      import { Animated } from 'react-native';
      import type { GenericTouchableProps } from './GenericTouchableProps';
      interface InternalProps {
        onStateChange?: (oldState: number, newState: number) => void;
      }
      export default class GenericTouchable extends Component<GenericTouchableProps & InternalProps> {
        override render() {
          const coreProps = {
            onLayout: this.props.onLayout,
          };
          return <Animated.View {...coreProps} style={this.props.style}>{this.props.children}</Animated.View>;
        }
      }`,
      'TouchableHighlight.tsx': `
      import { Component } from 'react';
      import type { TouchableHighlightProps as RNTouchableHighlightProps, ViewStyle } from 'react-native';
      import GenericTouchable from './GenericTouchable';
      import type { GenericTouchableProps } from './GenericTouchableProps';
      export type TouchableHighlightProps = RNTouchableHighlightProps & GenericTouchableProps;
      export default class TouchableHighlight extends Component<TouchableHighlightProps> {
        override render() {
          const { style = {}, ...rest } = this.props;
          const extra: ViewStyle | null = null;
          return <GenericTouchable {...rest} style={[style, extra]} />;
        }
      }`,
      'TouchableNativeFeedback.tsx': `
      import { Component } from 'react';
      import type { TouchableNativeFeedbackProps as RNTouchableNativeFeedbackProps } from 'react-native';
      import GenericTouchable from './GenericTouchable';
      import type { GenericTouchableProps } from './GenericTouchableProps';
      export type TouchableNativeFeedbackProps = RNTouchableNativeFeedbackProps & GenericTouchableProps;
      export default class TouchableNativeFeedback extends Component<TouchableNativeFeedbackProps> {
        override render() {
          const { style = {}, ...rest } = this.props;
          return <GenericTouchable {...rest} style={style} />;
        }
      }`,
      'TouchableOpacity.tsx': `
      import { Component } from 'react';
      import { Animated } from 'react-native';
      import type { TouchableOpacityProps as RNTouchableOpacityProps } from 'react-native';
      import GenericTouchable from './GenericTouchable';
      import type { GenericTouchableProps } from './GenericTouchableProps';
      export type TouchableOpacityProps = RNTouchableOpacityProps & GenericTouchableProps & { useNativeAnimations?: boolean };
      export default class TouchableOpacity extends Component<TouchableOpacityProps> {
        opacity = new Animated.Value(1);
        override render() {
          const { style = {}, ...rest } = this.props;
          return <GenericTouchable {...rest} style={[style, { opacity: this.opacity as unknown as number }]} />;
        }
      }`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('preserves onLayout and style when TouchableWithoutFeedbackProps is imported under an alias', () => {
  const port = portSource(
    'react-touchable-without-feedback-alias',
    {
      'index.ts': `
      import type { TouchableWithoutFeedbackProps as RNTwfProps } from 'react-native';
      export const readLayout = (props: RNTwfProps) => props.onLayout;
      export const readStyle = (props: RNTwfProps) => props.style;`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});
