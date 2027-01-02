import type * as React from 'react';
import type {
  INativeSyntheticEvent as NativeSyntheticEvent,
  IHostInstance as View,
  IViewProps as _ViewProps,
} from '@symbiote-native/react';
type IViewProps = Omit<
  _ViewProps,
  'onPress' | 'onPressIn' | 'onPressOut' | 'onPressMove' | 'onLongPress'
>;
import NativeSafeAreaView from './specs/NativeSafeAreaView';
import type { Edges, Metrics, CornerAdaptation } from '../core/types';
export type { Edge, EdgeMode, EdgeRecord, Edges, EdgeInsets, Rect, Metrics, CornerAdaptation, CornerAdaptedInsets } from '../core/types';
type IInsetChangedEvent = NativeSyntheticEvent<Metrics>;
type IInsetChangeNativeCallback = (event: IInsetChangedEvent) => void;
type INativeSafeAreaProviderProps = IViewProps & {
  ref?: React.Ref<View>;
  children?: React.ReactNode;
  onInsetsChange: IInsetChangeNativeCallback;
};
type INativeSafeAreaViewProps = IViewProps & {
  children?: React.ReactNode;
  mode?: 'padding' | 'margin';
  edges?: Edges;
  cornerAdaptation?: CornerAdaptation;
};
type INativeSafeAreaViewInstance = InstanceType<
  typeof NativeSafeAreaView
>;
export type {
  IInsetChangedEvent as InsetChangedEvent,
  IInsetChangeNativeCallback as InsetChangeNativeCallback,
  INativeSafeAreaProviderProps as NativeSafeAreaProviderProps,
  INativeSafeAreaViewProps as NativeSafeAreaViewProps,
  INativeSafeAreaViewInstance as NativeSafeAreaViewInstance,
};
