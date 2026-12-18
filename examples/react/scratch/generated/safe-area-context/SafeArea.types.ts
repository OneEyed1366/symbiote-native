import type * as React from 'react';
import type {
  INativeSyntheticEvent as NativeSyntheticEvent,
  IHostInstance as View,
  IViewProps as _ViewProps,
} from '@symbiote-native/react';
type ViewProps = Omit<
  _ViewProps,
  'onPress' | 'onPressIn' | 'onPressOut' | 'onPressMove' | 'onLongPress'
>;
import NativeSafeAreaView from './specs/NativeSafeAreaView';
export type Edge = 'top' | 'right' | 'bottom' | 'left';
export type EdgeMode = 'off' | 'additive' | 'maximum';
export type CornerAdaptation = 'vertical' | 'horizontal';
export type EdgeRecord = Partial<Record<Edge, EdgeMode>>;
export type Edges = readonly Edge[] | Readonly<EdgeRecord>;
export interface EdgeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface CornerAdaptedInsets {
  vertical: EdgeInsets;
  horizontal: EdgeInsets;
}
export interface Metrics {
  insets: EdgeInsets;
  frame: Rect;
  verticalCornerAdaptedInsets?: EdgeInsets;
  horizontalCornerAdaptedInsets?: EdgeInsets;
}
export type InsetChangedEvent = NativeSyntheticEvent<Metrics>;
export type InsetChangeNativeCallback = (event: InsetChangedEvent) => void;
export interface NativeSafeAreaProviderProps extends ViewProps {
  ref?: React.Ref<View>;
  children?: React.ReactNode;
  onInsetsChange: InsetChangeNativeCallback;
}
export interface NativeSafeAreaViewProps extends ViewProps {
  children?: React.ReactNode;
  mode?: 'padding' | 'margin';
  edges?: Edges;
  cornerAdaptation?: CornerAdaptation;
}
export type NativeSafeAreaViewInstance = InstanceType<
  typeof NativeSafeAreaView
>;
