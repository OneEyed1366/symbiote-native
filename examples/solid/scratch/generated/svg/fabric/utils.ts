import type { IViewProps as VP } from '@symbiote-native/solid';
type ViewProps = Omit<
  VP,
  | 'pointerEvents'
  | 'hitSlop'
  | 'onPress'
  | 'onPressIn'
  | 'onPressOut'
  | 'onPressMove'
  | 'onLongPress'
>;
export type { ViewProps };
