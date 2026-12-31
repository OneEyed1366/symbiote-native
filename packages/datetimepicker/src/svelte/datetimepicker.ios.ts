import { IOS_DISPLAY } from '../core/constants';
import { Platform } from '@symbiote-native/svelte';
import type { IOSDisplay } from '../core/types';
export const getDisplaySafe = (display: IOSDisplay): IOSDisplay => {
  const majorVersionIOS = parseInt(String(Platform.Version), 10);
  if (display === IOS_DISPLAY.inline && majorVersionIOS < 14) {
    return IOS_DISPLAY.spinner;
  }
  if (majorVersionIOS < 14) {
    return IOS_DISPLAY.spinner;
  }
  return display;
};
export { default } from './Picker.ios.svelte';
