<script setup lang="ts">
import { computed } from 'vue';
import { committedRef } from '../host-instance';
import { hostInstance } from '../host-instance';
import { runEffect } from '../effect';
import { Commands } from '../specs/LottieAnimationViewNativeComponent';
import '../specs/LottieAnimationViewNativeComponent';
import { parsePossibleSources } from './utils';
import { processColor } from '@symbiote-native/vue';
import type { INativeSyntheticEvent as NativeSyntheticEvent } from '@symbiote-native/vue';
import type { ILottieViewHandle, Props } from './index';

const {
  source,
  progress = 0,
  speed: _speed = 1,
  loop = true,
  autoPlay = false,
  enableMergePathsAndroidForKitKatAndAbove = false,
  applyOpacityToLayersAndroid = false,
  enableSafeModeAndroid = false,
  cacheComposition = true,
  useNativeLooping = false,
  resizeMode = 'contain',
  colorFilters: _colorFilters = [],
  textFiltersAndroid = [],
  textFiltersIOS = [],
  style = undefined,
  duration = undefined,
  containerStyle = undefined,
  onAnimationFinish = undefined,
  onAnimationFailure = undefined,
  onAnimationLoaded = undefined,
  hover = undefined
} = defineProps<{
  source: Props["source"];
  progress?: Props["progress"];
  speed?: Props["speed"];
  loop?: Props["loop"];
  autoPlay?: Props["autoPlay"];
  enableMergePathsAndroidForKitKatAndAbove?: Props["enableMergePathsAndroidForKitKatAndAbove"];
  applyOpacityToLayersAndroid?: Props["applyOpacityToLayersAndroid"];
  enableSafeModeAndroid?: Props["enableSafeModeAndroid"];
  cacheComposition?: Props["cacheComposition"];
  useNativeLooping?: Props["useNativeLooping"];
  resizeMode?: Props["resizeMode"];
  colorFilters?: Props["colorFilters"];
  textFiltersAndroid?: Props["textFiltersAndroid"];
  textFiltersIOS?: Props["textFiltersIOS"];
  style?: Props["style"];
  duration?: Props["duration"];
  containerStyle?: Props["containerStyle"];
  onAnimationFinish?: Props["onAnimationFinish"];
  onAnimationFailure?: Props["onAnimationFailure"];
  onAnimationLoaded?: Props["onAnimationLoaded"];
  hover?: Props["hover"];
}>();
defineOptions({
  inheritAttrs: false
});
const lottieAnimationViewRef: {
  current: import("@symbiote-native/vue").IHostInstance | undefined;
} = {
  current: undefined
};
function play(startFrame?: number, endFrame?: number) {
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
  onAnimationFinish?.(evt.nativeEvent.isCancelled);
};
const _onAnimationFailure = (evt: NativeSyntheticEvent<{
  error: string;
}>) => {
  onAnimationFailure?.(evt.nativeEvent.error);
};
const _onAnimationLoaded = () => {
  onAnimationLoaded?.();
};
function captureRef(ref: import("@symbiote-native/vue").IHostInstance) {
  if (ref === null) {
    return;
  }
  lottieAnimationViewRef.current = ref;
  if (autoPlay === true) {
    play();
  }
}
const handle: ILottieViewHandle = {
  play,
  reset,
  pause,
  resume
};
defineExpose(handle);
runEffect(() => {
  if (hover != undefined && __DEV__) {
    console.warn('lottie-react-native: hover is only supported on web');
  }
}, []);
runEffect(() => {
  if (source == null) {
    console.warn('LottieView needs `source` parameter, provided value for source:', source);
  }
}, [() => source]);
const sources = computed(() => {
  if (source == null) throw new Error("read behind its guard");
  return parsePossibleSources(source);
});
const speed = computed(() => {
  if (source == null) throw new Error("read behind its guard");
  return duration && (sources.value ?? (() => {
    throw new TypeError("Cannot read properties of sources");
  })()).sourceJson && (source as any).fr ? Math.round((source as any).op / (source as any).fr * 1000 / duration) : _speed;
});
const colorFilters = computed(() => {
  if (source == null) throw new Error("read behind its guard");
  return _colorFilters?.map(colorFilter => ({
    ...colorFilter,
    color: processColor(colorFilter.color)
  }));
});
const _captureRefBox = committedRef(captureRef);
const _nativeView2 = "LottieAnimationView";
const _nativeView4 = "LottieAnimationView";
</script>

<template>
  <template v-if="!(source == null) && containerStyle">
  <view :style="containerStyle" :collapsable="false">
    <component :is="_nativeView2" :ref="(node: unknown) => { _captureRefBox.current = hostInstance(node) ?? null; }" v-bind="{
  ...$attrs,
  'progress': progress,
  'loop': loop,
  'enableMergePathsAndroidForKitKatAndAbove': enableMergePathsAndroidForKitKatAndAbove,
  'applyOpacityToLayersAndroid': applyOpacityToLayersAndroid,
  'enableSafeModeAndroid': enableSafeModeAndroid,
  'cacheComposition': cacheComposition,
  'useNativeLooping': useNativeLooping,
  'hover': hover,
  'colorFilters': colorFilters,
  'textFiltersAndroid': textFiltersAndroid,
  'textFiltersIOS': textFiltersIOS,
  'speed': speed,
  'style': style,
  'onAnimationFinish': _onAnimationFinish,
  'onAnimationFailure': _onAnimationFailure,
  'onAnimationLoaded': _onAnimationLoaded,
  'autoPlay': autoPlay,
  'resizeMode': resizeMode,
  ...sources
}">
      <slot />
    </component>
  </view>
  </template>
  <template v-if="!(source == null) && !containerStyle">
  <component :is="_nativeView4" :ref="(node: unknown) => { _captureRefBox.current = hostInstance(node) ?? null; }" v-bind="{
  ...$attrs,
  'progress': progress,
  'loop': loop,
  'enableMergePathsAndroidForKitKatAndAbove': enableMergePathsAndroidForKitKatAndAbove,
  'applyOpacityToLayersAndroid': applyOpacityToLayersAndroid,
  'enableSafeModeAndroid': enableSafeModeAndroid,
  'cacheComposition': cacheComposition,
  'useNativeLooping': useNativeLooping,
  'hover': hover,
  'colorFilters': colorFilters,
  'textFiltersAndroid': textFiltersAndroid,
  'textFiltersIOS': textFiltersIOS,
  'speed': speed,
  'style': style,
  'onAnimationFinish': _onAnimationFinish,
  'onAnimationFailure': _onAnimationFailure,
  'onAnimationLoaded': _onAnimationLoaded,
  'autoPlay': autoPlay,
  'resizeMode': resizeMode,
  ...sources
}">
    <slot />
  </component>
  </template>
</template>
