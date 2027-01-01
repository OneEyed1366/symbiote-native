import type {
  INativeSyntheticEvent as NativeSyntheticEvent,
  IViewProps as ViewProps,
} from '@symbiote-native/vue';
import NativeSafeAreaView from './specs/NativeSafeAreaView';
import type { Edges, Metrics, CornerAdaptation } from '../core/types';
export type { Edge, EdgeMode, EdgeRecord, Edges, EdgeInsets, Rect, Metrics, CornerAdaptation, CornerAdaptedInsets } from '../core/types';
export type IInsetChangedEvent = NativeSyntheticEvent<Metrics>;
export type IInsetChangeNativeCallback = (event: IInsetChangedEvent) => void;
export type INativeSafeAreaProviderProps = ViewProps & {
  onInsetsChange: IInsetChangeNativeCallback;
};
export type INativeSafeAreaViewProps = ViewProps & {
  mode?: 'padding' | 'margin';
  edges?: Edges;
  cornerAdaptation?: CornerAdaptation;
};
export type INativeSafeAreaViewInstance = InstanceType<
  typeof NativeSafeAreaView
>;
export type {
  IInsetChangedEvent as InsetChangedEvent,
  IInsetChangeNativeCallback as InsetChangeNativeCallback,
  INativeSafeAreaProviderProps as NativeSafeAreaProviderProps,
  INativeSafeAreaViewProps as NativeSafeAreaViewProps,
  INativeSafeAreaViewInstance as NativeSafeAreaViewInstance,
};
