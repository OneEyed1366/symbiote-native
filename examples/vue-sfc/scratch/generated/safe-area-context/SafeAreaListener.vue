<script setup lang="ts">
import './NativeSafeAreaProvider';
import { styles } from './SafeAreaContext';
import type { SafeAreaListenerProps } from './SafeAreaContext';

const {
  onChange,
  style = undefined
} = defineProps<{
  onChange: SafeAreaListenerProps["onChange"];
  style?: SafeAreaListenerProps["style"];
}>();
const _nativeView4 = "RNCSafeAreaProvider";
const onInsetsChange = (e: Parameters<NonNullable<import("./specs/NativeSafeAreaProvider").NativeProps["onInsetsChange"]>>[0]) => {
  onChange({
    insets: e.nativeEvent.insets,
    frame: e.nativeEvent.frame
  });
};
</script>

<template>
  <component :is="_nativeView4" :style="[styles.fill, style]" @insets-change="onInsetsChange">
    <slot />
  </component>
</template>
