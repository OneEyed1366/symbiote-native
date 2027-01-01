import { runEffect } from '@symbiote-native/vue/port-runtime';
import { defineComponent } from '@vue/runtime-core';
import { Platform } from "@symbiote-native/vue";
import type { BaseProps } from '../core/types';
const DateTimePicker = defineComponent((props: BaseProps, {
  slots
}) => {
  runEffect(() => {
    console.warn(`DateTimePicker is not supported on: ${Platform.OS}`);
  }, []);
  return () => null;
}, {
  name: "DateTimePicker",
  props: []
});
export default DateTimePicker;
