import WebViewComponent from './WebViewComponent.ios.svelte';
import { runEffect } from '@symbiote-native/svelte/port-runtime';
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
export function useWarnIfChanges<T>(
  value: { readonly current: T },
  name: string,
) {
  const ref = { current: value.current };
  runEffect(() => {
    const _value = value.current;
    if (ref.current !== _value) {
      console.warn(
        `Changes to property ${name} do nothing after the initial render.`,
      );
      ref.current = _value;
    }
  }, [() => value.current]);
}

const isFileUploadSupported: () => Promise<boolean> = async () => true;

const WebView = Object.assign(WebViewComponent, { isFileUploadSupported });

export default WebView;
