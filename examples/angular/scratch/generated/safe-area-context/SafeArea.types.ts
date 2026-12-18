import type {
  INativeSyntheticEvent as NativeSyntheticEvent,
  IElementProps as _ViewProps,
} from '@symbiote-native/angular';
type ViewProps = Omit<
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
  onInsetsChange: InsetChangeNativeCallback;
}
export interface NativeSafeAreaViewProps extends ViewProps {
  mode?: 'padding' | 'margin';
  edges?: Edges;
  cornerAdaptation?: CornerAdaptation;
}
export type NativeSafeAreaViewInstance = InstanceType<
  typeof NativeSafeAreaView
>;
