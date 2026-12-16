<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import { Dimensions } from '@symbiote-native/vue';
import './NativeSafeAreaProvider';
import { SafeAreaCornerAdaptedInsetsContext, SafeAreaFrameContext, SafeAreaInsetsContext, pickInsets, styles, useParentSafeAreaFrame, useParentSafeAreaInsets } from './SafeAreaContext';
import type { CornerAdaptedInsets } from './SafeArea.types';
import type { EdgeInsets } from './SafeArea.types';
import type { InsetChangedEvent } from './SafeArea.types';
import type { Rect } from './SafeArea.types';
import type { SafeAreaProviderProps } from './SafeAreaContext';

const {
  initialMetrics = undefined,
  initialSafeAreaInsets = undefined,
  style = undefined
} = defineProps<{
  initialMetrics?: SafeAreaProviderProps["initialMetrics"];
  initialSafeAreaInsets?: SafeAreaProviderProps["initialSafeAreaInsets"];
  style?: SafeAreaProviderProps["style"];
}>();
const parentInsets = useParentSafeAreaInsets();
const parentFrame = useParentSafeAreaFrame();
const parentCornerInsets = SafeAreaCornerAdaptedInsetsContext.read();
const insets = shallowRef<EdgeInsets | null>(initialMetrics?.insets ?? initialSafeAreaInsets ?? parentInsets.value ?? null);
const cornerInsets = shallowRef<CornerAdaptedInsets | null>(initialMetrics ? {
  vertical: initialMetrics.verticalCornerAdaptedInsets ?? initialMetrics.insets,
  horizontal: initialMetrics.horizontalCornerAdaptedInsets ?? initialMetrics.insets
} : initialSafeAreaInsets ? {
  vertical: initialSafeAreaInsets,
  horizontal: initialSafeAreaInsets
} : parentCornerInsets.value);
const frame = shallowRef<Rect>(initialMetrics?.frame ?? parentFrame.value ?? {
  x: 0,
  y: 0,
  width: Dimensions.get('window').width,
  height: Dimensions.get('window').height
});
const onInsetsChange = (event: InsetChangedEvent) => {
  const {
    nativeEvent: {
      frame: nextFrame,
      insets: nextInsets,
      verticalCornerAdaptedInsets: nextVerticalInsets = nextInsets,
      horizontalCornerAdaptedInsets: nextHorizontalInsets = nextInsets
    }
  } = event;
  frame.value = (curFrame => {
    if (nextFrame && (nextFrame.height !== curFrame.height || nextFrame.width !== curFrame.width || nextFrame.x !== curFrame.x || nextFrame.y !== curFrame.y)) {
      return nextFrame;
    } else {
      return curFrame;
    }
  })(frame.value);
  insets.value = (curInsets => pickInsets(curInsets, nextInsets))(insets.value);
  cornerInsets.value = (curInsets => {
    const vertical = pickInsets(curInsets?.vertical ?? null, nextVerticalInsets);
    const horizontal = pickInsets(curInsets?.horizontal ?? null, nextHorizontalInsets);
    if (curInsets && vertical === curInsets.vertical && horizontal === curInsets.horizontal) {
      return curInsets;
    }
    return {
      vertical,
      horizontal
    };
  })(cornerInsets.value);
};
const cornerInsetsValue = computed(() => cornerInsets.value ?? (insets.value != null ? {
  vertical: insets.value,
  horizontal: insets.value
} : null));
const _nativeView2 = "RNCSafeAreaProvider";
SafeAreaFrameContext.provide(frame);
SafeAreaInsetsContext.provide(insets);
SafeAreaCornerAdaptedInsetsContext.provide(cornerInsetsValue);
</script>

<template>
  <component :is="_nativeView2" :style="[styles.fill, style]" @insets-change="onInsetsChange">
    <slot v-if="insets != null" />
  </component>
</template>
