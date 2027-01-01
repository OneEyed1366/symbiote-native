import { asChild } from '@symbiote-native/solid/port-runtime';
import { runEffect } from '@symbiote-native/solid/port-runtime';
import { Platform } from "@symbiote-native/solid";
import type { BaseProps } from '../core/types';
const DateTimePicker = (props: BaseProps) => {
  runEffect(() => {
    console.warn(`DateTimePicker is not supported on: ${Platform.OS}`);
  }, []);
  return asChild(props);
};
export default DateTimePicker;
