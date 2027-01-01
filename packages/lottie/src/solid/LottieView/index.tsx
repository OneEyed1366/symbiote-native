import { NativeView } from '@symbiote-native/solid/port-runtime';
import { runEffect } from '@symbiote-native/solid/port-runtime';
import { splitProps } from 'solid-js';
import { processColor } from "@symbiote-native/solid";
import type { INativeSyntheticEvent as NativeSyntheticEvent, IStyleProp as StyleProp, IViewStyle as ViewStyle } from "@symbiote-native/solid";
import { parsePossibleSources } from '../../core/utils';
import type { LottieViewProps } from '../../core/types';
import { Commands } from '../../core/specs/LottieAnimationViewNativeComponent';
const NativeLottieAnimationView = "LottieAnimationView";
type Props = LottieViewProps & {
  containerStyle?: StyleProp<ViewStyle>;
};
export const LottieView = (_props: Props & {
  ref?: (handle: ILottieViewHandle) => void;
}) => {
  const [, props] = splitProps(_props, ["source", "progress", "speed", "loop", "autoPlay", "enableMergePathsAndroidForKitKatAndAbove", "applyOpacityToLayersAndroid", "enableSafeModeAndroid", "cacheComposition", "useNativeLooping", "resizeMode", "colorFilters", "textFiltersAndroid", "textFiltersIOS", "style", "duration", "containerStyle", "onAnimationFinish", "onAnimationFailure", "onAnimationLoaded", "hover", "ref"]);
  const lottieAnimationViewRef: {
    current: import("@symbiote-native/solid").IHostInstance | undefined;
  } = {
    current: undefined
  };
  function play(startFrame?: number, endFrame?: number): void {
    Commands.play(lottieAnimationViewRef.current, startFrame ?? -1, endFrame ?? -1);
  }
  function reset() {
    Commands.reset(lottieAnimationViewRef.current);
  }
  function pause() {
    Commands.pause(lottieAnimationViewRef.current);
  }
  function resume() {
    Commands.resume(lottieAnimationViewRef.current);
  }
  const _onAnimationFinish = (evt: NativeSyntheticEvent<{
    isCancelled: boolean;
  }>) => {
    _props.onAnimationFinish?.(evt.nativeEvent.isCancelled);
  };
  const _onAnimationFailure = (evt: NativeSyntheticEvent<{
    error: string;
  }>) => {
    _props.onAnimationFailure?.(evt.nativeEvent.error);
  };
  const _onAnimationLoaded = () => {
    _props.onAnimationLoaded?.();
  };
  function captureRef(ref: import("@symbiote-native/solid").IHostInstance) {
    if (ref === null) {
      return;
    }
    lottieAnimationViewRef.current = ref;
    if ((_props.autoPlay === undefined ? false : _props.autoPlay) === true) {
      play();
    }
  }
  const handle: ILottieViewHandle = {
    play,
    reset,
    pause,
    resume
  };
  _props.ref?.(handle);
  runEffect(() => {
    if (_props.hover != undefined && __DEV__) {
      console.warn('lottie-react-native: hover is only supported on web');
    }
  }, []);
  runEffect(() => {
    if (_props.source == null) {
      console.warn('LottieView needs `source` parameter, provided value for source:', _props.source);
    }
  }, [() => _props.source]);
  const sources = () => {
    if (_props.source == null) throw new Error("read behind its guard");
    return parsePossibleSources(_props.source);
  };
  const speed = () => {
    if (_props.source == null) throw new Error("read behind its guard");
    return _props.duration && (sources() ?? (() => {
      throw new TypeError("Cannot read properties of sources");
    })()).sourceJson && (_props.source as any).fr ? Math.round((_props.source as any).op / (_props.source as any).fr * 1000 / _props.duration) : _props.speed === undefined ? 1 : _props.speed;
  };
  const colorFilters = () => {
    if (_props.source == null) throw new Error("read behind its guard");
    return (_props.colorFilters === undefined ? [] : _props.colorFilters)?.map(colorFilter => ({
      ...colorFilter,
      color: processColor(colorFilter.color)
    }));
  };
  let _captureRefBoxNode: import('@symbiote-native/solid').IHostInstance | null = null;
  const _captureRefBox = {
    set current(node: import('@symbiote-native/solid').IHostInstance | null) {
      if (node === _captureRefBoxNode) return;
      _captureRefBoxNode = node;
      if (node !== null) captureRef(node);
    }
  };
  return <>{!(_props.source == null) && _props.containerStyle ? <view style={_props.containerStyle} collapsable={false}>
          {<NativeView view={NativeLottieAnimationView} ref={(node: import("@symbiote-native/solid").IHostInstance) => {
        _captureRefBox.current = node;
      }} {...props} progress={_props.progress === undefined ? 0 : _props.progress} loop={_props.loop === undefined ? true : _props.loop} enableMergePathsAndroidForKitKatAndAbove={_props.enableMergePathsAndroidForKitKatAndAbove === undefined ? false : _props.enableMergePathsAndroidForKitKatAndAbove} applyOpacityToLayersAndroid={_props.applyOpacityToLayersAndroid === undefined ? false : _props.applyOpacityToLayersAndroid} enableSafeModeAndroid={_props.enableSafeModeAndroid === undefined ? false : _props.enableSafeModeAndroid} cacheComposition={_props.cacheComposition === undefined ? true : _props.cacheComposition} useNativeLooping={_props.useNativeLooping === undefined ? false : _props.useNativeLooping} hover={_props.hover} colorFilters={colorFilters()} textFiltersAndroid={_props.textFiltersAndroid === undefined ? [] : _props.textFiltersAndroid} textFiltersIOS={_props.textFiltersIOS === undefined ? [] : _props.textFiltersIOS} speed={speed()} style={_props.style} onAnimationFinish={_onAnimationFinish} onAnimationFailure={_onAnimationFailure} onAnimationLoaded={_onAnimationLoaded} autoPlay={_props.autoPlay === undefined ? false : _props.autoPlay} resizeMode={_props.resizeMode === undefined ? 'contain' : _props.resizeMode} {...sources()} />}
        </view> : null}{!(_props.source == null) && !_props.containerStyle ? <NativeView view={NativeLottieAnimationView} ref={(node: import("@symbiote-native/solid").IHostInstance) => {
      _captureRefBox.current = node;
    }} {...props} progress={_props.progress === undefined ? 0 : _props.progress} loop={_props.loop === undefined ? true : _props.loop} enableMergePathsAndroidForKitKatAndAbove={_props.enableMergePathsAndroidForKitKatAndAbove === undefined ? false : _props.enableMergePathsAndroidForKitKatAndAbove} applyOpacityToLayersAndroid={_props.applyOpacityToLayersAndroid === undefined ? false : _props.applyOpacityToLayersAndroid} enableSafeModeAndroid={_props.enableSafeModeAndroid === undefined ? false : _props.enableSafeModeAndroid} cacheComposition={_props.cacheComposition === undefined ? true : _props.cacheComposition} useNativeLooping={_props.useNativeLooping === undefined ? false : _props.useNativeLooping} hover={_props.hover} colorFilters={colorFilters()} textFiltersAndroid={_props.textFiltersAndroid === undefined ? [] : _props.textFiltersAndroid} textFiltersIOS={_props.textFiltersIOS === undefined ? [] : _props.textFiltersIOS} speed={speed()} style={_props.style} onAnimationFinish={_onAnimationFinish} onAnimationFailure={_onAnimationFailure} onAnimationLoaded={_onAnimationLoaded} autoPlay={_props.autoPlay === undefined ? false : _props.autoPlay} resizeMode={_props.resizeMode === undefined ? 'contain' : _props.resizeMode} {...sources()} /> : null}</>;
};
export type ILottieViewHandle = {
  play: (startFrame?: number, endFrame?: number) => void;
  reset: () => void;
  pause: () => void;
  resume: () => void;
};
