import { registerCallableModule as reactNativeRegisterCallableModule } from 'react-native';
import WebViewComponent from './WebViewComponent.android.svelte';
import { resolveImageSource as _resolveImageSource } from '@symbiote-native/engine';

import BatchedBridge from 'react-native/Libraries/BatchedBridge/BatchedBridge';
import EventEmitter from 'react-native/Libraries/vendor/emitter/EventEmitter';

import {
  type WebViewMessageEvent,
  type ShouldStartLoadRequestEvent,
} from './WebViewTypes';
export const resolveAssetSource = _resolveImageSource;
export const directEventEmitter = new EventEmitter();

const registerCallableModule: (name: string, module: object) => void =
  reactNativeRegisterCallableModule ??
  BatchedBridge.registerCallableModule.bind(BatchedBridge);

registerCallableModule('RNCWebViewMessagingModule', {
  onShouldStartLoadWithRequest: (
    event: ShouldStartLoadRequestEvent & { messagingModuleName?: string },
  ) => {
    directEventEmitter.emit('onShouldStartLoadWithRequest', event);
  },
  onMessage: (
    event: WebViewMessageEvent & { messagingModuleName?: string },
  ) => {
    directEventEmitter.emit('onMessage', event);
  },
});

const isFileUploadSupported = async () => true;

const WebView = Object.assign(WebViewComponent, { isFileUploadSupported });

export default WebView;
