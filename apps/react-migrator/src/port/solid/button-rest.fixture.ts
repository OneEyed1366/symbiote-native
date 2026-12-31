export const BUTTON_REST = `
import * as React from 'react';
import { View } from 'react-native';
type RawProps = { testID?: string; rippleColor?: string; capture?: (props: object) => void };
type BaseProps = RawProps & { delayLongPress?: number; onPress?: () => void; children?: React.ReactNode };
type RectProps = BaseProps & { underlayColor?: string; activeOpacity?: number; children?: React.ReactNode };
const Raw = ({ testID, capture, ...rest }: RawProps) => <View testID={testID} onLayout={() => capture?.(rest)} />;
class InnerBase extends React.Component<BaseProps> {
  static defaultProps = { delayLongPress: 600 };
  render() {
    const { rippleColor, ...rest } = this.props;
    return <Raw rippleColor={rippleColor} {...rest} />;
  }
}
const Base = (props: BaseProps) => <InnerBase {...props} />;
class InnerRect extends React.Component<RectProps> {
  static defaultProps = { underlayColor: 'black', activeOpacity: 0.105 };
  render() {
    const { children, activeOpacity, ...rest } = this.props;
    return <Base {...rest} onPress={this.props.onPress}>{children}</Base>;
  }
}
export const Button = (props: RectProps) => <InnerRect {...props} />;
`;
