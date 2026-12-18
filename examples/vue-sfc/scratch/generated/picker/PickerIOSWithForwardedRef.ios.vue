<script setup lang="ts">
import { computed, shallowRef, useSlots } from 'vue';
import { Children } from './children';
import { hostInstance } from './host-instance';
import { runEffect } from './effect';
import './RNCPickerNativeComponent';
import { Commands as iOSPickerCommands } from './RNCPickerNativeComponent';
import { processColor } from '@symbiote-native/vue';
import { styles } from './PickerIOS.ios';

const {
  selectedValue,
  selectionColor,
  themeVariant,
  testID,
  itemStyle,
  numberOfLines,
  onChange,
  onValueChange,
  style,
  accessibilityLabel,
  accessibilityHint
} = defineProps(["selectedValue","selectionColor","themeVariant","testID","itemStyle","numberOfLines","onChange","onValueChange","style","accessibilityLabel","accessibilityHint"]);
const slots = useSlots();
const nativePickerRef: {
  current: import("@symbiote-native/vue").IHostInstance | null;
} = {
  current: null
};
const nativeSelectedIndex = shallowRef<{
  value: number | null | undefined;
}>({
  value: null
});
const _useMemo = computed(() => {
  const [items, selectedIndex] = (() => {
    let selectedIndex = 0;
    const items = Children.toArray(slots.default?.()).map((child, index) => {
      if (child === null) {
        return null;
      }
      if (child.props.value === selectedValue) {
        selectedIndex = index;
      }
      return {
        value: child.props.value,
        label: child.props.label,
        textColor: processColor(child.props.color),
        testID: child.props.testID
      };
    });
    return [items, selectedIndex];
  })();
  return {
    items: items,
    selectedIndex: selectedIndex
  };
});
const items = computed(() => _useMemo.value.items);
const selectedIndex = computed(() => _useMemo.value.selectedIndex);
const parsedNumberOfLines = computed(() => {
  let parsedNumberOfLines = Math.round(numberOfLines ?? 1);
  if (parsedNumberOfLines < 1) {
    parsedNumberOfLines = 1;
  }
  return parsedNumberOfLines;
});
runEffect(() => {
  let jsValue = 0;
  Children.toArray(slots.default?.()).forEach(function (child: any, index: number) {
    if (child.props.value === selectedValue) {
      jsValue = index;
    }
  });
  const shouldUpdateNativePicker = nativeSelectedIndex.value.value != null && nativeSelectedIndex.value.value !== jsValue;
  if (shouldUpdateNativePicker && nativePickerRef.current) {
    if (Object(globalThis)?.nativeFabricUIManager) {
      iOSPickerCommands.setNativeSelectedIndex(nativePickerRef.current, jsValue);
    } else {
      nativePickerRef.current.setNativeProps({
        selectedIndex: jsValue
      });
    }
  }
}, [() => selectedValue, () => nativeSelectedIndex.value, () => slots.default?.()]);
const _onChange = (event: any) => {
  onChange?.(event);
  onValueChange?.(event.nativeEvent.newValue, event.nativeEvent.newIndex);
  nativeSelectedIndex.value = {
    value: event.nativeEvent.newIndex
  };
};
const handle = {
  measure: (...args: Parameters<import("@symbiote-native/vue").IHostInstance["measure"]>) => nativePickerRef.current?.measure(...args),
  measureInWindow: (...args: Parameters<import("@symbiote-native/vue").IHostInstance["measureInWindow"]>) => nativePickerRef.current?.measureInWindow(...args),
  measureLayout: (...args: Parameters<import("@symbiote-native/vue").IHostInstance["measureLayout"]>) => nativePickerRef.current?.measureLayout(...args),
  setNativeProps: (...args: Parameters<import("@symbiote-native/vue").IHostInstance["setNativeProps"]>) => nativePickerRef.current?.setNativeProps(...args),
  focus: (...args: Parameters<import("@symbiote-native/vue").IHostInstance["focus"]>) => nativePickerRef.current?.focus(...args),
  blur: (...args: Parameters<import("@symbiote-native/vue").IHostInstance["blur"]>) => nativePickerRef.current?.blur(...args)
};
defineExpose(handle);
const _nativeView2 = "RNCPicker";
</script>

<template>
  <view :style="style">
    <component :is="_nativeView2" :ref="(node: unknown) => { nativePickerRef.current = hostInstance(node) ?? null; }" :themeVariant="themeVariant" :testID="testID" :accessibilityLabel="accessibilityLabel" :accessibilityHint="accessibilityHint" :style="[styles.pickerIOS, itemStyle]" :items="items" @change="_onChange" :numberOfLines="parsedNumberOfLines" :selectedIndex="selectedIndex" :selectionColor="processColor(selectionColor)" />
  </view>
</template>
