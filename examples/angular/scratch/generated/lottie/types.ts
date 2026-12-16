import type { CSSProperties } from 'react';
import type {
  IStyleProp as StyleProp,
  IViewStyle as ViewStyle,
  ISymbioteEvent as LayoutChangeEvent,
} from '@symbiote-native/angular';
export interface AnimationObject {
  v: string;
  fr: number;
  ip: number;
  op: number;
  w: number;
  h: number;
  nm?: string;
  ddd?: number;
  assets: any[];
  layers: any[];
  markers?: any[];
}
type ColorFilter = {
  keypath: string;
  color: string;
};
type TextFilterIOS = {
  keypath: string;
  text: string;
};
type TextFilterAndroid = {
  find: string;
  replace: string;
};
export interface LottieViewProps {
  source:
    | string
    | AnimationObject
    | {
        uri: string;
      }
    | number;
  progress?: number;
  speed?: number;
  duration?: number;
  loop?: boolean;
  style?: StyleProp<ViewStyle>;
  webStyle?: CSSProperties;
  resizeMode?: 'cover' | 'contain' | 'center';
  renderMode?: 'AUTOMATIC' | 'HARDWARE' | 'SOFTWARE';
  autoPlay?: boolean;
  onAnimationFinish?: (isCancelled: boolean) => void;
  onAnimationFailure?: (error: string) => void;
  onAnimationLoaded?: () => void;
  onAnimationLoop?: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
  colorFilters?: Array<ColorFilter>;
  testID?: string;
  enableMergePathsAndroidForKitKatAndAbove?: boolean;
  applyOpacityToLayersAndroid?: boolean;
  enableSafeModeAndroid?: boolean;
  cacheComposition?: boolean;
  textFiltersAndroid?: Array<TextFilterAndroid>;
  imageAssetsFolder?: string;
  hardwareAccelerationAndroid?: boolean;
  textFiltersIOS?: Array<TextFilterIOS>;
  useNativeLooping?: boolean;
  hover?: boolean;
  direction?: 1 | -1;
}
