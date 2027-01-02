import { Platform } from '@symbiote-native/angular';
const warn = (..._args: unknown[]) => {
  console.warn(`DateTimePickerAndroid is not supported on: ${Platform.OS}`);
};
export const DateTimePickerAndroid = {
  open: warn,
  dismiss: warn,
};
