import type { IElementProps as _ViewProps } from '@symbiote-native/angular';
type VP = Omit<
  _ViewProps,
  | 'onPress'
  | 'onPressIn'
  | 'onPressOut'
  | 'onPressMove'
  | 'onLongPress'
  | 'style'
  | 'styleProp'
> & {
  style?: import('@symbiote-native/angular').IStyleProp<
    import('@symbiote-native/angular').IViewStyle
  >;
};
type ViewProps = Omit<VP, 'pointerEvents' | 'hitSlop'>;
export type { ViewProps };
