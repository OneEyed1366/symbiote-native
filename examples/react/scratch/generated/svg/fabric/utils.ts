import type { IViewProps as _ViewProps } from '@symbiote-native/react';
type VP = Omit<
  _ViewProps,
  'onPress' | 'onPressIn' | 'onPressOut' | 'onPressMove' | 'onLongPress'
>;
type ViewProps = Omit<VP, 'pointerEvents' | 'hitSlop'>;
export type { ViewProps };
