import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const nonReactViewTargets = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.svelte,
  PORT_TARGET.solid,
] as const;

it.each(nonReactViewTargets)(
  'preserves onLayout and style on ported TouchableWithoutFeedbackProps in %s',
  target => {
    const port = portSource(
      `touchable-without-feedback-props-${target}`,
      {
        'index.ts': `export { default as GenericTouchable } from './GenericTouchable';`,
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
        import { View } from 'react-native';
        import type { GenericTouchableProps } from './GenericTouchableProps';
        interface InternalProps {
          onStateChange?: (oldState: number, newState: number) => void;
        }
        export default class GenericTouchable extends Component<GenericTouchableProps & InternalProps> {
          override render() {
            const coreProps = {
              onLayout: this.props.onLayout,
            };
            return <View {...coreProps} style={this.props.style}>{this.props.children}</View>;
          }
        }`,
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each(nonReactViewTargets)(
  'preserves onLayout and style when TouchableWithoutFeedbackProps is aliased in %s',
  target => {
    const port = portSource(
      `touchable-without-feedback-alias-${target}`,
      {
        'index.ts': `
        import type { TouchableWithoutFeedbackProps as RNTwfProps } from 'react-native';
        export const readLayout = (props: RNTwfProps) => props.onLayout;
        export const readStyle = (props: RNTwfProps) => props.style;`,
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
