import WebViewComponent from './WebViewComponent.ios.vue';
import { runEffect } from './effect';
import type { ComputedRef } from '@vue/runtime-core';
import { resolveImageSource as _resolveImageSource } from '@symbiote-native/engine';

import { type DecelerationRateConstant } from './WebViewTypes';
export const resolveAssetSource = _resolveImageSource;
export const processDecelerationRate = (
  decelerationRate: DecelerationRateConstant | number | undefined,
) => {
  let newDecelerationRate = decelerationRate;
  if (newDecelerationRate === 'normal') {
    newDecelerationRate = 0.998;
  } else if (newDecelerationRate === 'fast') {
    newDecelerationRate = 0.99;
  }
  return newDecelerationRate;
};
export function useWarnIfChanges<T extends unknown>(
  value: ComputedRef<T>,
  name: string,
) {
  const ref = { current: value.value };
  runEffect(() => {
    const _value = value.value;
    if (ref.current !== _value) {
      console.warn(
        `Changes to property ${name} do nothing after the initial render.`,
      );
      ref.current = _value;
    }
  }, [() => value.value]);
}

const isFileUploadSupported: () => Promise<boolean> = async () => true;

const WebView = Object.assign(WebViewComponent, { isFileUploadSupported });

export default WebView;
