import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import type {
  INativeSyntheticEvent as NativeSyntheticEvent,
  IViewProps as ViewProps,
} from '@symbiote-native/solid';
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
