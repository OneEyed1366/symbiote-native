<script lang="ts">
import { hostProps } from '@symbiote-native/svelte/native-view-bridge';
import { runEffect } from '@symbiote-native/svelte/port-runtime';
import { Commands } from '../../core/specs/LottieAnimationViewNativeComponent';
import '../../core/specs/LottieAnimationViewNativeComponent';
import { parsePossibleSources } from '../../core/utils';
import { processColor } from '@symbiote-native/svelte';
import type { INativeSyntheticEvent as NativeSyntheticEvent } from '@symbiote-native/svelte';
import type { Props } from './index';

let {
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
  style,
  duration,
  containerStyle,
  onAnimationFinish,
  onAnimationFailure,
  onAnimationLoaded,
  hover,
  children,
  ...props
}: Props & {
  children?: import("svelte").Snippet;
} = $props();
const lottieAnimationViewRef: {
  current: import("@symbiote-native/svelte").IHostInstance | undefined;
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
function captureRef(ref: import("@symbiote-native/svelte").IHostInstance) {
  if (ref === null) {
    return;
  }
  lottieAnimationViewRef.current = ref;
  if (autoPlay === true) {
    play();
  }
}
export { play };
export { reset };
export { pause };
export { resume };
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
const sources = $derived.by(() => {
  if (source == null) throw new Error("read behind its guard");
  return parsePossibleSources(source);
});
const speed = $derived.by(() => {
  if (source == null) throw new Error("read behind its guard");
  return duration && (sources ?? (() => {
    throw new TypeError("Cannot read properties of sources");
  })()).sourceJson && (source as any).fr ? Math.round((source as any).op / (source as any).fr * 1000 / duration) : _speed;
});
const colorFilters = $derived.by(() => {
  if (source == null) throw new Error("read behind its guard");
  return _colorFilters?.map(colorFilter => ({
    ...colorFilter,
    color: processColor(colorFilter.color)
  }));
});
let _captureRefBoxNode: import('@symbiote-native/svelte').IHostInstance | null = null;
const _captureRefBox = {
  set current(node: import('@symbiote-native/svelte').IHostInstance | null) {
    if (node === _captureRefBoxNode) return;
    _captureRefBoxNode = node;
    if (node !== null) captureRef(node);
  }
};
</script>

{#if !(source == null) && containerStyle}
  <view style={containerStyle} collapsable={false}>
    <svelte:element this={'LottieAnimationView'} {@attach hostProps({
  ...props,
  progress: progress,
  loop: loop,
  enableMergePathsAndroidForKitKatAndAbove: enableMergePathsAndroidForKitKatAndAbove,
  applyOpacityToLayersAndroid: applyOpacityToLayersAndroid,
  enableSafeModeAndroid: enableSafeModeAndroid,
  cacheComposition: cacheComposition,
  useNativeLooping: useNativeLooping,
  hover: hover,
  colorFilters: colorFilters,
  textFiltersAndroid: textFiltersAndroid,
  textFiltersIOS: textFiltersIOS,
  speed: speed,
  style: style,
  onAnimationFinish: _onAnimationFinish,
  onAnimationFailure: _onAnimationFailure,
  onAnimationLoaded: _onAnimationLoaded,
  autoPlay: autoPlay,
  resizeMode: resizeMode,
  ...sources
})} {@attach (node: import('@symbiote-native/svelte').IHostInstance) => { _captureRefBox.current = node; }}>
      {@render children?.()}
    </svelte:element>
  </view>
{/if}
{#if !(source == null) && !containerStyle}
  <svelte:element this={'LottieAnimationView'} {@attach hostProps({
  ...props,
  progress: progress,
  loop: loop,
  enableMergePathsAndroidForKitKatAndAbove: enableMergePathsAndroidForKitKatAndAbove,
  applyOpacityToLayersAndroid: applyOpacityToLayersAndroid,
  enableSafeModeAndroid: enableSafeModeAndroid,
  cacheComposition: cacheComposition,
  useNativeLooping: useNativeLooping,
  hover: hover,
  colorFilters: colorFilters,
  textFiltersAndroid: textFiltersAndroid,
  textFiltersIOS: textFiltersIOS,
  speed: speed,
  style: style,
  onAnimationFinish: _onAnimationFinish,
  onAnimationFailure: _onAnimationFailure,
  onAnimationLoaded: _onAnimationLoaded,
  autoPlay: autoPlay,
  resizeMode: resizeMode,
  ...sources
})} {@attach (node: import('@symbiote-native/svelte').IHostInstance) => { _captureRefBox.current = node; }}>
    {@render children?.()}
  </svelte:element>
{/if}
