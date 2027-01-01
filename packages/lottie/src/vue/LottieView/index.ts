import { committedRef } from '@symbiote-native/vue/port-runtime';
import { hostInstance } from '@symbiote-native/vue/port-runtime';
import { runEffect } from '@symbiote-native/vue/port-runtime';
import { computed, defineComponent, h } from '@vue/runtime-core';
import { processColor } from "@symbiote-native/vue";
import type { INativeSyntheticEvent as NativeSyntheticEvent, IStyleProp as StyleProp, IViewStyle as ViewStyle } from "@symbiote-native/vue";
import { parsePossibleSources } from '../../core/utils';
import type { LottieViewProps } from '../../core/types';
import { Commands } from '../../core/specs/LottieAnimationViewNativeComponent';
const NativeLottieAnimationView = "LottieAnimationView";
type Props = LottieViewProps & {
  containerStyle?: StyleProp<ViewStyle>;
};
export const LottieView = defineComponent((props: Props, {
  slots,
  expose,
  attrs: _attrs2
}) => {
  const _attrs: Record<string, unknown> = _attrs2;
  const lottieAnimationViewRef: {
    current: import("@symbiote-native/vue").IHostInstance | undefined;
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
    props.onAnimationFinish?.(evt.nativeEvent.isCancelled);
  };
  const _onAnimationFailure = (evt: NativeSyntheticEvent<{
    error: string;
  }>) => {
    props.onAnimationFailure?.(evt.nativeEvent.error);
  };
  const _onAnimationLoaded = () => {
    props.onAnimationLoaded?.();
  };
  function captureRef(ref: import("@symbiote-native/vue").IHostInstance) {
    if (ref === null) {
      return;
    }
    lottieAnimationViewRef.current = ref;
    if ((props.autoPlay === undefined ? false : props.autoPlay) === true) {
      play();
    }
  }
  const handle: ILottieViewHandle = {
    play,
    reset,
    pause,
    resume
  };
  expose(handle);
  runEffect(() => {
    if (props.hover != undefined && __DEV__) {
      console.warn('lottie-react-native: hover is only supported on web');
    }
  }, []);
  runEffect(() => {
    if (props.source == null) {
      console.warn('LottieView needs `source` parameter, provided value for source:', props.source);
    }
  }, [() => props.source]);
  const sources = computed(() => {
    if (props.source == null) throw new Error("read behind its guard");
    return parsePossibleSources(props.source);
  });
  const speed = computed(() => {
    if (props.source == null) throw new Error("read behind its guard");
    return props.duration && (sources.value ?? (() => {
      throw new TypeError("Cannot read properties of sources");
    })()).sourceJson && (props.source as any).fr ? Math.round((props.source as any).op / (props.source as any).fr * 1000 / props.duration) : props.speed === undefined ? 1 : props.speed;
  });
  const colorFilters = computed(() => {
    if (props.source == null) throw new Error("read behind its guard");
    return (props.colorFilters === undefined ? [] : props.colorFilters)?.map(colorFilter => ({
      ...colorFilter,
      color: processColor(colorFilter.color)
    }));
  });
  const _captureRefBox = committedRef(captureRef);
  return () => !(props.source == null) && props.containerStyle ? h('view', { style: props.containerStyle, collapsable: false }, [
          h(NativeLottieAnimationView, {
        ..._attrs,
        progress: props.progress === undefined ? 0 : props.progress,
        loop: props.loop === undefined ? true : props.loop,
        enableMergePathsAndroidForKitKatAndAbove: props.enableMergePathsAndroidForKitKatAndAbove === undefined ? false : props.enableMergePathsAndroidForKitKatAndAbove,
        applyOpacityToLayersAndroid: props.applyOpacityToLayersAndroid === undefined ? false : props.applyOpacityToLayersAndroid,
        enableSafeModeAndroid: props.enableSafeModeAndroid === undefined ? false : props.enableSafeModeAndroid,
        cacheComposition: props.cacheComposition === undefined ? true : props.cacheComposition,
        useNativeLooping: props.useNativeLooping === undefined ? false : props.useNativeLooping,
        hover: props.hover,
        colorFilters: colorFilters.value,
        textFiltersAndroid: props.textFiltersAndroid === undefined ? [] : props.textFiltersAndroid,
        textFiltersIOS: props.textFiltersIOS === undefined ? [] : props.textFiltersIOS,
        speed: speed.value,
        style: props.style,
        onAnimationFinish: _onAnimationFinish,
        onAnimationFailure: _onAnimationFailure,
        onAnimationLoaded: _onAnimationLoaded,
        autoPlay: props.autoPlay === undefined ? false : props.autoPlay,
        resizeMode: props.resizeMode === undefined ? 'contain' : props.resizeMode,
        ...sources.value,
        ref: node => {
          _captureRefBox.current = hostInstance(node) ?? null;
        }
      }, [slots.default?.()])
        ]) : !(props.source == null) && !props.containerStyle ? h(NativeLottieAnimationView, {
      ..._attrs,
      progress: props.progress === undefined ? 0 : props.progress,
      loop: props.loop === undefined ? true : props.loop,
      enableMergePathsAndroidForKitKatAndAbove: props.enableMergePathsAndroidForKitKatAndAbove === undefined ? false : props.enableMergePathsAndroidForKitKatAndAbove,
      applyOpacityToLayersAndroid: props.applyOpacityToLayersAndroid === undefined ? false : props.applyOpacityToLayersAndroid,
      enableSafeModeAndroid: props.enableSafeModeAndroid === undefined ? false : props.enableSafeModeAndroid,
      cacheComposition: props.cacheComposition === undefined ? true : props.cacheComposition,
      useNativeLooping: props.useNativeLooping === undefined ? false : props.useNativeLooping,
      hover: props.hover,
      colorFilters: colorFilters.value,
      textFiltersAndroid: props.textFiltersAndroid === undefined ? [] : props.textFiltersAndroid,
      textFiltersIOS: props.textFiltersIOS === undefined ? [] : props.textFiltersIOS,
      speed: speed.value,
      style: props.style,
      onAnimationFinish: _onAnimationFinish,
      onAnimationFailure: _onAnimationFailure,
      onAnimationLoaded: _onAnimationLoaded,
      autoPlay: props.autoPlay === undefined ? false : props.autoPlay,
      resizeMode: props.resizeMode === undefined ? 'contain' : props.resizeMode,
      ...sources.value,
      ref: node => {
        _captureRefBox.current = hostInstance(node) ?? null;
      }
    }, [slots.default?.()]) : null;
}, {
  name: "LottieView",
  props: ["source", "progress", "speed", "loop", "autoPlay", "enableMergePathsAndroidForKitKatAndAbove", "applyOpacityToLayersAndroid", "enableSafeModeAndroid", "cacheComposition", "useNativeLooping", "resizeMode", "colorFilters", "textFiltersAndroid", "textFiltersIOS", "style", "duration", "containerStyle", "onAnimationFinish", "onAnimationFailure", "onAnimationLoaded", "hover"],
  inheritAttrs: false
});
export type ILottieViewHandle = {
  play: (startFrame?: number, endFrame?: number) => void;
  reset: () => void;
  pause: () => void;
  resume: () => void;
};
