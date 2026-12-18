<script setup lang="ts">
import { useTemplateRef } from 'vue';
import PickerAndroid from './PickerAndroid';
import PickerIOS from './PickerIOS';
import PickerMacOS from './PickerMacOS';
import PickerWindows from './PickerWindows';
import { Platform } from '@symbiote-native/vue';
import { MODE_DIALOG, _invokePlatformRef } from './Picker';
import type { IPickerHandle } from './Picker';

const {
  mode = MODE_DIALOG
} = defineProps(["mode"]);
defineOptions({
  inheritAttrs: false
});
const pickerRefTemplate = useTemplateRef("pickerRefChild");
const pickerRef = {
  get current() {
    return pickerRefTemplate.value;
  }
};
const blur = () => {
  _invokePlatformRef(pickerRef.current, "blur");
};
const focus = () => {
  _invokePlatformRef(pickerRef.current, "focus");
};
const handle: IPickerHandle = {
  blur,
  focus
};
defineExpose(handle);
</script>

<template>
  <template v-if="Platform.OS === 'ios'">
  <PickerIOS v-bind="$attrs" :mode="mode">
    <slot />
  </PickerIOS>
  </template>
  <template v-if="!(Platform.OS === 'ios') && Platform.OS === 'macos'">
  <PickerMacOS v-bind="$attrs" :mode="mode">
    <slot />
  </PickerMacOS>
  </template>
  <template v-if="!(Platform.OS === 'ios') && !(Platform.OS === 'macos') && Platform.OS === 'android'">
  <PickerAndroid ref="pickerRefChild" v-bind="$attrs" :mode="mode">
    <slot />
  </PickerAndroid>
  </template>
  <template v-if="!(Platform.OS === 'ios') && !(Platform.OS === 'macos') && !(Platform.OS === 'android') && Platform.OS === 'windows'">
  <PickerWindows v-bind="$attrs" :mode="mode">
    <slot />
  </PickerWindows>
  </template>
</template>
