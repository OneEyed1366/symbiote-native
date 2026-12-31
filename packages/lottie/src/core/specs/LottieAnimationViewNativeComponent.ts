import type {
  BubblingEventHandler,
  Int32,
  Double,
  Float,
} from 'react-native/Libraries/Types/CodegenTypes';
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
import { codegenNativeCommands } from '@symbiote-native/engine';
import type { HostComponent } from 'react-native';
import type {
  IProcessedColorValue as ProcessedColorValue,
} from '@symbiote-native/engine';
export type IOnAnimationFinishEvent = Readonly<{
  isCancelled: boolean;
}>;
export type IAnimationFailureEvent = Readonly<{
  error: string;
}>;
type IAnimationLoadedEvent = Readonly<Record<string, never>>;
type IColorFilterStruct = Readonly<{
  keypath: string;
  color: ProcessedColorValue;
}>;
type ITextFilterIOSStruct = Readonly<{
  keypath: string;
  text: string;
}>;
type ITextFilterAndroidStruct = Readonly<{
  find: string;
  replace: string;
}>;
export type INativeProps = {
  resizeMode?: string;
  renderMode?: string;
  sourceName?: string;
  sourceJson?: string;
  sourceURL?: string;
  sourceDotLottieURI?: string;
  imageAssetsFolder?: string;
  progress?: Float;
  speed?: Double;
  loop?: boolean;
  autoPlay?: boolean;
  enableMergePathsAndroidForKitKatAndAbove?: boolean;
  applyOpacityToLayersAndroid?: boolean;
  enableSafeModeAndroid?: boolean;
  hardwareAccelerationAndroid?: boolean;
  cacheComposition?: boolean;
  colorFilters?: ReadonlyArray<IColorFilterStruct>;
  dummy?: Readonly<{
    dummy: boolean;
  }>;
  textFiltersAndroid?: ReadonlyArray<ITextFilterAndroidStruct>;
  textFiltersIOS?: ReadonlyArray<ITextFilterIOSStruct>;
  onAnimationFinish?: BubblingEventHandler<
    IOnAnimationFinishEvent,
    'onAnimationFinish'
  >;
  onAnimationFailure?: BubblingEventHandler<
    IAnimationFailureEvent,
    'onAnimationFailure'
  >;
  onAnimationLoaded?: BubblingEventHandler<
    IAnimationLoadedEvent,
    'onAnimationLoaded'
  >;
};
type INativeCommands = {
  play: (
    viewRef: import('@symbiote-native/engine').IHostInstance,
    startFrame: Int32,
    endFrame: Int32,
  ) => void;
  reset: (viewRef: import('@symbiote-native/engine').IHostInstance) => void;
  pause: (viewRef: import('@symbiote-native/engine').IHostInstance) => void;
  resume: (viewRef: import('@symbiote-native/engine').IHostInstance) => void;
};
const commands = codegenNativeCommands<INativeCommands>({
  supportedCommands: ['play', 'reset', 'pause', 'resume'],
});
export { commands as Commands };
export default codegenNativeComponent<INativeProps>(
  'LottieAnimationView',
) as HostComponent<INativeProps>;
