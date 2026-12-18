<script setup lang="ts">
import { computed } from 'vue';
import { DrawNode } from './draw-node';
import { hostInstance } from './host-instance';
import { Commands } from './RNCWebViewNativeComponent';
import './RNCWebViewNativeComponent';
import RNCWebViewModule from './NativeRNCWebViewModule';
import { defaultOriginWhitelist } from './WebViewShared';
import { defaultRenderError } from './WebViewShared';
import { defaultRenderLoading } from './WebViewShared';
import invariant from 'invariant';
import styles from './WebView.styles';
import { useWebViewLogic } from './WebViewShared';
import { processDecelerationRate, resolveAssetSource, useWarnIfChanges } from './WebView.ios';
import type { IOSWebViewProps } from './WebViewTypes';
import type { WebViewSourceUri } from './WebViewTypes';

const {
  fraudulentWebsiteWarningEnabled = true,
  javaScriptEnabled = true,
  cacheEnabled = true,
  originWhitelist = defaultOriginWhitelist,
  useSharedProcessPool = true,
  textInteractionEnabled = true,
  injectedJavaScript = undefined,
  injectedJavaScriptBeforeContentLoaded = undefined,
  injectedJavaScriptForMainFrameOnly = true,
  injectedJavaScriptBeforeContentLoadedForMainFrameOnly = true,
  injectedJavaScriptObject = undefined,
  startInLoadingState = undefined,
  onNavigationStateChange = undefined,
  onLoadStart = undefined,
  onError = undefined,
  onLoad = undefined,
  onLoadEnd = undefined,
  onLoadProgress = undefined,
  onContentProcessDidTerminate: onContentProcessDidTerminateProp = undefined,
  onFileDownload = undefined,
  onHttpError: onHttpErrorProp = undefined,
  onMessage: onMessageProp = undefined,
  onOpenWindow: onOpenWindowProp = undefined,
  renderLoading = undefined,
  renderError = undefined,
  style = undefined,
  containerStyle = undefined,
  source = undefined,
  nativeConfig = undefined,
  allowsInlineMediaPlayback = undefined,
  allowsPictureInPictureMediaPlayback = true,
  allowsAirPlayForMediaPlayback = undefined,
  mediaPlaybackRequiresUserAction = undefined,
  dataDetectorTypes = undefined,
  incognito = undefined,
  decelerationRate: decelerationRateProp = undefined,
  onShouldStartLoadWithRequest: onShouldStartLoadWithRequestProp = undefined,
  removeIosKeyboardObserver = undefined
} = defineProps<{
  fraudulentWebsiteWarningEnabled?: IOSWebViewProps["fraudulentWebsiteWarningEnabled"];
  javaScriptEnabled?: IOSWebViewProps["javaScriptEnabled"];
  cacheEnabled?: IOSWebViewProps["cacheEnabled"];
  originWhitelist?: IOSWebViewProps["originWhitelist"];
  useSharedProcessPool?: IOSWebViewProps["useSharedProcessPool"];
  textInteractionEnabled?: IOSWebViewProps["textInteractionEnabled"];
  injectedJavaScript?: IOSWebViewProps["injectedJavaScript"];
  injectedJavaScriptBeforeContentLoaded?: IOSWebViewProps["injectedJavaScriptBeforeContentLoaded"];
  injectedJavaScriptForMainFrameOnly?: IOSWebViewProps["injectedJavaScriptForMainFrameOnly"];
  injectedJavaScriptBeforeContentLoadedForMainFrameOnly?: IOSWebViewProps["injectedJavaScriptBeforeContentLoadedForMainFrameOnly"];
  injectedJavaScriptObject?: IOSWebViewProps["injectedJavaScriptObject"];
  startInLoadingState?: IOSWebViewProps["startInLoadingState"];
  onNavigationStateChange?: IOSWebViewProps["onNavigationStateChange"];
  onLoadStart?: IOSWebViewProps["onLoadStart"];
  onError?: IOSWebViewProps["onError"];
  onLoad?: IOSWebViewProps["onLoad"];
  onLoadEnd?: IOSWebViewProps["onLoadEnd"];
  onLoadProgress?: IOSWebViewProps["onLoadProgress"];
  onContentProcessDidTerminate?: IOSWebViewProps["onContentProcessDidTerminate"];
  onFileDownload?: IOSWebViewProps["onFileDownload"];
  onHttpError?: IOSWebViewProps["onHttpError"];
  onMessage?: IOSWebViewProps["onMessage"];
  onOpenWindow?: IOSWebViewProps["onOpenWindow"];
  renderLoading?: IOSWebViewProps["renderLoading"];
  renderError?: IOSWebViewProps["renderError"];
  style?: IOSWebViewProps["style"];
  containerStyle?: IOSWebViewProps["containerStyle"];
  source?: IOSWebViewProps["source"];
  nativeConfig?: IOSWebViewProps["nativeConfig"];
  allowsInlineMediaPlayback?: IOSWebViewProps["allowsInlineMediaPlayback"];
  allowsPictureInPictureMediaPlayback?: IOSWebViewProps["allowsPictureInPictureMediaPlayback"];
  allowsAirPlayForMediaPlayback?: IOSWebViewProps["allowsAirPlayForMediaPlayback"];
  mediaPlaybackRequiresUserAction?: IOSWebViewProps["mediaPlaybackRequiresUserAction"];
  dataDetectorTypes?: IOSWebViewProps["dataDetectorTypes"];
  incognito?: IOSWebViewProps["incognito"];
  decelerationRate?: IOSWebViewProps["decelerationRate"];
  onShouldStartLoadWithRequest?: IOSWebViewProps["onShouldStartLoadWithRequest"];
  removeIosKeyboardObserver?: IOSWebViewProps["removeIosKeyboardObserver"];
}>();
defineOptions({
  inheritAttrs: false
});
const webViewRef: {
  current: import("@symbiote-native/vue").IHostInstance | null;
} = {
  current: null
};
const onShouldStartLoadWithRequestCallback = (shouldStart: boolean, _url: string, lockIdentifier = 0) => {
  RNCWebViewModule.shouldStartLoadWithLockIdentifier(shouldStart, lockIdentifier);
};
const _useWebViewLogic = useWebViewLogic({
  onNavigationStateChange,
  onLoad,
  onError,
  onHttpErrorProp,
  onLoadEnd,
  onLoadProgress,
  onLoadStart,
  onMessageProp,
  onOpenWindowProp,
  startInLoadingState,
  originWhitelist,
  onShouldStartLoadWithRequestProp,
  onShouldStartLoadWithRequestCallback,
  onContentProcessDidTerminateProp
});
const onLoadingStart = computed(() => _useWebViewLogic.value.onLoadingStart);
const onShouldStartLoadWithRequest = computed(() => _useWebViewLogic.value.onShouldStartLoadWithRequest);
const onMessage = computed(() => _useWebViewLogic.value.onMessage);
const viewState = computed(() => _useWebViewLogic.value.viewState);
const setViewState = computed(() => _useWebViewLogic.value.setViewState);
const lastErrorEvent = computed(() => _useWebViewLogic.value.lastErrorEvent);
const onHttpError = computed(() => _useWebViewLogic.value.onHttpError);
const onLoadingError = computed(() => _useWebViewLogic.value.onLoadingError);
const onLoadingFinish = computed(() => _useWebViewLogic.value.onLoadingFinish);
const onLoadingProgress = computed(() => _useWebViewLogic.value.onLoadingProgress);
const onOpenWindow = computed(() => _useWebViewLogic.value.onOpenWindow);
const onContentProcessDidTerminate = computed(() => _useWebViewLogic.value.onContentProcessDidTerminate);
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
  clearCache: (includeDiskFiles: boolean) => webViewRef.current && Commands.clearCache(webViewRef.current, includeDiskFiles)
};
defineExpose(handle);
useWarnIfChanges(computed(() => allowsInlineMediaPlayback), 'allowsInlineMediaPlayback');
useWarnIfChanges(computed(() => allowsPictureInPictureMediaPlayback), 'allowsPictureInPictureMediaPlayback');
useWarnIfChanges(computed(() => allowsAirPlayForMediaPlayback), 'allowsAirPlayForMediaPlayback');
useWarnIfChanges(computed(() => incognito), 'incognito');
useWarnIfChanges(computed(() => mediaPlaybackRequiresUserAction), 'mediaPlaybackRequiresUserAction');
useWarnIfChanges(computed(() => dataDetectorTypes), 'dataDetectorTypes');
useWarnIfChanges(computed(() => removeIosKeyboardObserver), 'removeIosKeyboardObserver');
const otherView = computed(() => {
  let otherView = null;
  if (viewState.value === 'LOADING') {
    otherView = (renderLoading || defaultRenderLoading)();
  } else if (viewState.value === 'ERROR') {
    invariant(lastErrorEvent.value != null, 'lastErrorEvent expected to be non-null');
    otherView = (renderError || defaultRenderError)(lastErrorEvent.value?.domain, lastErrorEvent.value?.code ?? 0, lastErrorEvent.value?.description ?? '');
  }
  return otherView;
});
const webViewStyles = computed(() => [styles.container, styles.webView, style]);
const webViewContainerStyle = computed(() => [styles.container, containerStyle]);
const decelerationRate = computed(() => processDecelerationRate(decelerationRateProp));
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
  'fraudulentWebsiteWarningEnabled': fraudulentWebsiteWarningEnabled,
  'javaScriptEnabled': javaScriptEnabled,
  'cacheEnabled': cacheEnabled,
  'useSharedProcessPool': useSharedProcessPool,
  'textInteractionEnabled': textInteractionEnabled,
  'decelerationRate': decelerationRate,
  'messagingEnabled': typeof onMessageProp === 'function',
  'messagingModuleName': '',
  'onLoadingError': onLoadingError,
  'onLoadingFinish': onLoadingFinish,
  'onLoadingProgress': onLoadingProgress,
  'onFileDownload': onFileDownload,
  'onLoadingStart': onLoadingStart,
  'onHttpError': onHttpError,
  'onMessage': onMessage,
  'onOpenWindow': onOpenWindowProp && onOpenWindow,
  'hasOnOpenWindowEvent': onOpenWindowProp !== undefined,
  'onShouldStartLoadWithRequest': onShouldStartLoadWithRequest,
  'onContentProcessDidTerminate': onContentProcessDidTerminate,
  'injectedJavaScript': injectedJavaScript,
  'injectedJavaScriptBeforeContentLoaded': injectedJavaScriptBeforeContentLoaded,
  'injectedJavaScriptForMainFrameOnly': injectedJavaScriptForMainFrameOnly,
  'injectedJavaScriptBeforeContentLoadedForMainFrameOnly': injectedJavaScriptBeforeContentLoadedForMainFrameOnly,
  'injectedJavaScriptObject': JSON.stringify(injectedJavaScriptObject),
  'dataDetectorTypes': !dataDetectorTypes || Array.isArray(dataDetectorTypes) ? dataDetectorTypes : [dataDetectorTypes],
  'allowsAirPlayForMediaPlayback': allowsAirPlayForMediaPlayback,
  'allowsInlineMediaPlayback': allowsInlineMediaPlayback,
  'allowsPictureInPictureMediaPlayback': allowsPictureInPictureMediaPlayback,
  'incognito': incognito,
  'mediaPlaybackRequiresUserAction': mediaPlaybackRequiresUserAction,
  'removeIosKeyboardObserver': removeIosKeyboardObserver,
  'newSource': newSource,
  'style': webViewStyles,
  'hasOnFileDownload': !!onFileDownload,
  'source': sourceResolved,
  ...nativeConfig?.props
}">
      <slot />
    </NativeWebView>
    <DrawNode :value="otherView" />
  </view>
</template>
