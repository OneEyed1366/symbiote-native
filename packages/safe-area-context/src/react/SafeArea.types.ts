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
import type { Edge, EdgeMode, EdgeRecord, Edges, EdgeInsets, Rect, Metrics, CornerAdaptation, CornerAdaptedInsets } from '../core/types';
export type { Edge, EdgeMode, EdgeRecord, Edges, EdgeInsets, Rect, Metrics, CornerAdaptation, CornerAdaptedInsets } from '../core/types';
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
