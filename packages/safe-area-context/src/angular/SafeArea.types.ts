import type {
  INativeSyntheticEvent as NativeSyntheticEvent,
  IElementProps as _ViewProps,
} from '@symbiote-native/angular';
type IViewProps = Omit<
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
import type { Edges, Metrics, CornerAdaptation } from '../core/types';
export type { Edge, EdgeMode, EdgeRecord, Edges, EdgeInsets, Rect, Metrics, CornerAdaptation, CornerAdaptedInsets } from '../core/types';
type IInsetChangedEvent = NativeSyntheticEvent<Metrics>;
type IInsetChangeNativeCallback = (event: IInsetChangedEvent) => void;
type INativeSafeAreaProviderProps = IViewProps & {
  onInsetsChange: IInsetChangeNativeCallback;
};
type INativeSafeAreaViewProps = IViewProps & {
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
