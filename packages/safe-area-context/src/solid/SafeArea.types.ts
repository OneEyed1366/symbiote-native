import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import type {
  INativeSyntheticEvent as NativeSyntheticEvent,
  IViewProps as ViewProps,
} from '@symbiote-native/solid';
import NativeSafeAreaView from './specs/NativeSafeAreaView';
import type { Edge, EdgeMode, EdgeRecord, Edges, EdgeInsets, Rect, Metrics, CornerAdaptation, CornerAdaptedInsets } from '../core/types';
export type { Edge, EdgeMode, EdgeRecord, Edges, EdgeInsets, Rect, Metrics, CornerAdaptation, CornerAdaptedInsets } from '../core/types';
export type InsetChangedEvent = NativeSyntheticEvent<Metrics>;
export type InsetChangeNativeCallback = (event: InsetChangedEvent) => void;
export interface NativeSafeAreaProviderProps extends ViewProps {
  children?: JSX.Element;
  onInsetsChange: InsetChangeNativeCallback;
}
export interface NativeSafeAreaViewProps extends ViewProps {
  children?: JSX.Element;
  mode?: 'padding' | 'margin';
  edges?: Edges;
  cornerAdaptation?: CornerAdaptation;
}
export type NativeSafeAreaViewInstance = InstanceType<
  typeof NativeSafeAreaView
>;
