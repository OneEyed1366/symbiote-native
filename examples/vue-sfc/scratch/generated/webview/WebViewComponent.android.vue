<script lang="ts">
let uniqueRef = 0;
</script>

<script setup lang="ts">
import { computed } from 'vue';
import type { VNode } from 'vue';
import { DrawNode } from './draw-node';
import { hostInstance } from './host-instance';
import { runEffect } from './effect';
import { Commands } from './RNCWebViewNativeComponent';
import './RNCWebViewNativeComponent';
import RNCWebViewModule from './NativeRNCWebViewModule';
import { defaultOriginWhitelist } from './WebViewShared';
import { defaultRenderError } from './WebViewShared';
import { defaultRenderLoading } from './WebViewShared';
import invariant from 'invariant';
import styles from './WebView.styles';
import { useWebViewLogic } from './WebViewShared';
import { directEventEmitter, resolveAssetSource } from './WebView.android';
import type { AndroidWebViewProps } from './WebViewTypes';
import type { ShouldStartLoadRequestEvent } from './WebViewTypes';
import type { WebViewMessageEvent } from './WebViewTypes';
import type { WebViewSourceUri } from './WebViewTypes';

const {
  overScrollMode = 'always',
  javaScriptEnabled = true,
  thirdPartyCookiesEnabled = true,
  scalesPageToFit = true,
  allowsFullscreenVideo = false,
  allowFileAccess = false,
  saveFormDataDisabled = false,
  cacheEnabled = true,
  androidLayerType = 'none',
  originWhitelist = defaultOriginWhitelist,
  setSupportMultipleWindows = true,
  setBuiltInZoomControls = true,
  setDisplayZoomControls = false,
  nestedScrollEnabled = false,
  startInLoadingState = undefined,
  onNavigationStateChange = undefined,
  onLoadStart = undefined,
  onError = undefined,
  onLoad = undefined,
  onLoadEnd = undefined,
  onLoadSubResourceError = undefined,
  onLoadProgress = undefined,
  onHttpError: onHttpErrorProp = undefined,
  onRenderProcessGone: onRenderProcessGoneProp = undefined,
  onMessage: onMessageProp = undefined,
  onOpenWindow: onOpenWindowProp = undefined,
  renderLoading = undefined,
  renderError = undefined,
  style = undefined,
  containerStyle = undefined,
  source = undefined,
  nativeConfig = undefined,
  onShouldStartLoadWithRequest: onShouldStartLoadWithRequestProp = undefined,
  injectedJavaScriptObject = undefined,
  onScroll = undefined
} = defineProps<{
  overScrollMode?: AndroidWebViewProps["overScrollMode"];
  javaScriptEnabled?: AndroidWebViewProps["javaScriptEnabled"];
  thirdPartyCookiesEnabled?: AndroidWebViewProps["thirdPartyCookiesEnabled"];
  scalesPageToFit?: AndroidWebViewProps["scalesPageToFit"];
  allowsFullscreenVideo?: AndroidWebViewProps["allowsFullscreenVideo"];
  allowFileAccess?: AndroidWebViewProps["allowFileAccess"];
  saveFormDataDisabled?: AndroidWebViewProps["saveFormDataDisabled"];
  cacheEnabled?: AndroidWebViewProps["cacheEnabled"];
  androidLayerType?: AndroidWebViewProps["androidLayerType"];
  originWhitelist?: AndroidWebViewProps["originWhitelist"];
  setSupportMultipleWindows?: AndroidWebViewProps["setSupportMultipleWindows"];
  setBuiltInZoomControls?: AndroidWebViewProps["setBuiltInZoomControls"];
  setDisplayZoomControls?: AndroidWebViewProps["setDisplayZoomControls"];
  nestedScrollEnabled?: AndroidWebViewProps["nestedScrollEnabled"];
  startInLoadingState?: AndroidWebViewProps["startInLoadingState"];
  onNavigationStateChange?: AndroidWebViewProps["onNavigationStateChange"];
  onLoadStart?: AndroidWebViewProps["onLoadStart"];
  onError?: AndroidWebViewProps["onError"];
  onLoad?: AndroidWebViewProps["onLoad"];
  onLoadEnd?: AndroidWebViewProps["onLoadEnd"];
  onLoadSubResourceError?: AndroidWebViewProps["onLoadSubResourceError"];
  onLoadProgress?: AndroidWebViewProps["onLoadProgress"];
  onHttpError?: AndroidWebViewProps["onHttpError"];
  onRenderProcessGone?: AndroidWebViewProps["onRenderProcessGone"];
  onMessage?: AndroidWebViewProps["onMessage"];
  onOpenWindow?: AndroidWebViewProps["onOpenWindow"];
  renderLoading?: AndroidWebViewProps["renderLoading"];
  renderError?: AndroidWebViewProps["renderError"];
  style?: AndroidWebViewProps["style"];
  containerStyle?: AndroidWebViewProps["containerStyle"];
  source?: AndroidWebViewProps["source"];
  nativeConfig?: AndroidWebViewProps["nativeConfig"];
  onShouldStartLoadWithRequest?: AndroidWebViewProps["onShouldStartLoadWithRequest"];
  injectedJavaScriptObject?: AndroidWebViewProps["injectedJavaScriptObject"];
  onScroll?: AndroidWebViewProps["onScroll"];
}>();
defineOptions({
  inheritAttrs: false
});
const messagingModuleName: string = `WebViewMessageHandler${uniqueRef += 1}`;
const webViewRef: {
  current: import("@symbiote-native/vue").IHostInstance | null;
} = {
  current: null
};
const onShouldStartLoadWithRequestCallback = (shouldStart: boolean, url: string, lockIdentifier?: number) => {
  if (lockIdentifier) {
    RNCWebViewModule.shouldStartLoadWithLockIdentifier(shouldStart, lockIdentifier);
  } else if (shouldStart && webViewRef.current) {
    Commands.loadUrl(webViewRef.current, url);
  }
};
const _useWebViewLogic = useWebViewLogic({
  onNavigationStateChange,
  onLoad,
  onError,
  onHttpErrorProp,
  onLoadSubResourceError,
  onLoadEnd,
  onLoadProgress,
  onLoadStart,
  onRenderProcessGoneProp,
  onMessageProp,
  onOpenWindowProp,
  startInLoadingState,
  originWhitelist,
  onShouldStartLoadWithRequestProp,
  onShouldStartLoadWithRequestCallback
});
const onLoadingStart = computed(() => _useWebViewLogic.value.onLoadingStart);
const onShouldStartLoadWithRequest = computed(() => _useWebViewLogic.value.onShouldStartLoadWithRequest);
const onMessage = computed(() => _useWebViewLogic.value.onMessage);
const viewState = computed(() => _useWebViewLogic.value.viewState);
const setViewState = computed(() => _useWebViewLogic.value.setViewState);
const lastErrorEvent = computed(() => _useWebViewLogic.value.lastErrorEvent);
const onHttpError = computed(() => _useWebViewLogic.value.onHttpError);
const onLoadingError = computed(() => _useWebViewLogic.value.onLoadingError);
const onLoadingSubResourceError = computed(() => _useWebViewLogic.value.onLoadingSubResourceError);
const onLoadingFinish = computed(() => _useWebViewLogic.value.onLoadingFinish);
const onLoadingProgress = computed(() => _useWebViewLogic.value.onLoadingProgress);
const onOpenWindow = computed(() => _useWebViewLogic.value.onOpenWindow);
const onRenderProcessGone = computed(() => _useWebViewLogic.value.onRenderProcessGone);
const handle = {
  goForward: () => webViewRef.current && Commands.goForward(webViewRef.current),
  goBack: () => webViewRef.current && Commands.goBack(webViewRef.current),
  reload: () => {
    setViewState.value('LOADING');
    if (webViewRef.current) {
      Commands.reload(webViewRef.current);
    }
  },
  stopLoading: () => webViewRef.current && Commands.stopLoading(webViewRef.current),
  postMessage: (data: string) => webViewRef.current && Commands.postMessage(webViewRef.current, data),
  injectJavaScript: (data: string) => webViewRef.current && Commands.injectJavaScript(webViewRef.current, data),
  requestFocus: () => webViewRef.current && Commands.requestFocus(webViewRef.current),
  clearFormData: () => webViewRef.current && Commands.clearFormData(webViewRef.current),
  clearCache: (includeDiskFiles: boolean) => webViewRef.current && Commands.clearCache(webViewRef.current, includeDiskFiles),
  clearHistory: () => webViewRef.current && Commands.clearHistory(webViewRef.current)
};
defineExpose(handle);
runEffect(() => {
  const onShouldStartLoadWithRequestSubscription = directEventEmitter.addListener('onShouldStartLoadWithRequest', (event: ShouldStartLoadRequestEvent & {
    messagingModuleName?: string;
  }) => {
    if (event.messagingModuleName === messagingModuleName) {
      const {
        messagingModuleName: _,
        ...rest
      } = event;
      onShouldStartLoadWithRequest.value(rest);
    }
  });
  const onMessageSubscription = directEventEmitter.addListener('onMessage', (event: WebViewMessageEvent & {
    messagingModuleName?: string;
  }) => {
    if (event.messagingModuleName === messagingModuleName) {
      const {
        messagingModuleName: _,
        ...rest
      } = event;
      onMessage.value(rest);
    }
  });
  return () => {
    onShouldStartLoadWithRequestSubscription.remove();
    onMessageSubscription.remove();
  };
}, [() => messagingModuleName, () => onMessage.value, () => onShouldStartLoadWithRequest.value]);
const otherView = computed(() => {
  let otherView: VNode | undefined;
  if (viewState.value === 'LOADING') {
    otherView = (renderLoading || defaultRenderLoading)();
  } else if (viewState.value === 'ERROR') {
    invariant(lastErrorEvent.value != null, 'lastErrorEvent expected to be non-null');
    if (lastErrorEvent.value) {
      otherView = (renderError || defaultRenderError)(lastErrorEvent.value.domain, lastErrorEvent.value.code, lastErrorEvent.value.description);
    }
  }
  return otherView;
});
const webViewStyles = computed(() => [styles.container, styles.webView, style]);
const webViewContainerStyle = computed(() => [styles.container, containerStyle]);
runEffect(() => {
  if (typeof source !== 'number' && source && 'method' in source) {
    if (source.method === 'POST' && source.headers) {
      console.warn('WebView: `source.headers` is not supported when using POST.');
    } else if (source.method === 'GET' && source.body) {
      console.warn('WebView: `source.body` is not supported when using GET.');
    }
  }
}, [() => source]);
const NativeWebView = computed(() => nativeConfig?.component || "RNCWebView");
const sourceResolved = computed(() => resolveAssetSource(source));
const newSource = computed(() => typeof sourceResolved.value === 'object' ? Object.entries(sourceResolved.value as WebViewSourceUri).reduce((prev, [currKey, currValue]) => {
  return {
    ...prev,
    [currKey]: currKey === 'headers' && currValue && typeof currValue === 'object' ? Object.entries(currValue).map(([key, value]) => {
      return {
        name: key,
        value
      };
    }) : currValue
  };
}, {}) : sourceResolved.value);
</script>

<template>
  <view :style="webViewContainerStyle">
    <NativeWebView :key="'webViewKey'" :ref="(node: unknown) => { webViewRef.current = hostInstance(node) ?? null; }" v-bind="{
  ...$attrs,
  ...{
    onScroll: onScroll
  },
  'messagingEnabled': typeof onMessageProp === 'function',
  'messagingModuleName': messagingModuleName,
  'hasOnScroll': !!onScroll,
  'onLoadingError': onLoadingError,
  'onLoadingSubResourceError': onLoadingSubResourceError,
  'onLoadingFinish': onLoadingFinish,
  'onLoadingProgress': onLoadingProgress,
  'onLoadingStart': onLoadingStart,
  'onHttpError': onHttpError,
  'onRenderProcessGone': onRenderProcessGone,
  'onMessage': onMessage,
  'onOpenWindow': onOpenWindow,
  'hasOnOpenWindowEvent': onOpenWindowProp !== undefined,
  'onShouldStartLoadWithRequest': onShouldStartLoadWithRequest,
  'source': sourceResolved,
  'newSource': newSource,
  'style': webViewStyles,
  'overScrollMode': overScrollMode,
  'javaScriptEnabled': javaScriptEnabled,
  'thirdPartyCookiesEnabled': thirdPartyCookiesEnabled,
  'scalesPageToFit': scalesPageToFit,
  'allowsFullscreenVideo': allowsFullscreenVideo,
  'allowFileAccess': allowFileAccess,
  'saveFormDataDisabled': saveFormDataDisabled,
  'cacheEnabled': cacheEnabled,
  'androidLayerType': androidLayerType,
  'setSupportMultipleWindows': setSupportMultipleWindows,
  'setBuiltInZoomControls': setBuiltInZoomControls,
  'setDisplayZoomControls': setDisplayZoomControls,
  'nestedScrollEnabled': nestedScrollEnabled,
  'injectedJavaScriptObject': JSON.stringify(injectedJavaScriptObject),
  ...nativeConfig?.props
}">
      <slot />
    </NativeWebView>
    <DrawNode :value="otherView" />
  </view>
</template>
