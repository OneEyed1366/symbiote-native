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
import type { Edge, EdgeMode, EdgeRecord, Edges, EdgeInsets, Rect, Metrics, CornerAdaptation, CornerAdaptedInsets } from '../core/types';
export type { Edge, EdgeMode, EdgeRecord, Edges, EdgeInsets, Rect, Metrics, CornerAdaptation, CornerAdaptedInsets } from '../core/types';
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
