import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import type {
  INativeSyntheticEvent as NativeSyntheticEvent,
  IViewProps as ViewProps,
} from '@symbiote-native/solid';
import NativeSafeAreaView from './specs/NativeSafeAreaView';
import type { Edges, Metrics, CornerAdaptation } from '../core/types';
export type { Edge, EdgeMode, EdgeRecord, Edges, EdgeInsets, Rect, Metrics, CornerAdaptation, CornerAdaptedInsets } from '../core/types';
type IInsetChangedEvent = NativeSyntheticEvent<Metrics>;
type IInsetChangeNativeCallback = (event: IInsetChangedEvent) => void;
type INativeSafeAreaProviderProps = ViewProps & {
  children?: JSX.Element;
  onInsetsChange: IInsetChangeNativeCallback;
};
type INativeSafeAreaViewProps = ViewProps & {
  children?: JSX.Element;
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
