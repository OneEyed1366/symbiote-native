import { Platform } from '@symbiote-native/vue';
const warn = () => {
  console.warn(`DateTimePickerAndroid is not supported on: ${Platform.OS}`);
};
export const DateTimePickerAndroid = {
  open: warn,
  dismiss: warn,
};
