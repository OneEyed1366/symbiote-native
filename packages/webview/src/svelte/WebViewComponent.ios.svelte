<script lang="ts">
import { hostProps } from '@symbiote-native/svelte/native-view-bridge';
import { DrawNode } from '@symbiote-native/svelte/port-runtime';
import { Commands } from './RNCWebViewNativeComponent';
import './RNCWebViewNativeComponent';
import RNCWebViewModule from '../core/NativeRNCWebViewModule';
import { defaultOriginWhitelist } from './WebViewShared.runes.svelte';
import { defaultRenderError } from './WebViewShared.runes.svelte';
import { defaultRenderLoading } from './WebViewShared.runes.svelte';
import invariant from 'invariant';
import styles from '../core/WebView.styles';
import { useWebViewLogic } from './WebViewShared.runes.svelte';
import { processDecelerationRate, resolveAssetSource, useWarnIfChanges } from './WebView.ios';
import type { IOSWebViewProps } from './WebViewTypes';
import type { WebViewSourceUri } from './WebViewTypes';

let {
  fraudulentWebsiteWarningEnabled = true,
  javaScriptEnabled = true,
  cacheEnabled = true,
  originWhitelist: _originWhitelist,
  useSharedProcessPool = true,
  textInteractionEnabled = true,
  injectedJavaScript,
  injectedJavaScriptBeforeContentLoaded,
  injectedJavaScriptForMainFrameOnly = true,
  injectedJavaScriptBeforeContentLoadedForMainFrameOnly = true,
  injectedJavaScriptObject,
  startInLoadingState,
  onNavigationStateChange,
  onLoadStart,
  onError,
  onLoad,
  onLoadEnd,
  onLoadProgress,
  onContentProcessDidTerminate: onContentProcessDidTerminateProp,
  onFileDownload,
  onHttpError: onHttpErrorProp,
  onMessage: onMessageProp,
  onOpenWindow: onOpenWindowProp,
  renderLoading,
  renderError,
  style,
  containerStyle,
  source,
  nativeConfig,
  allowsInlineMediaPlayback,
  allowsPictureInPictureMediaPlayback = true,
  allowsAirPlayForMediaPlayback,
  mediaPlaybackRequiresUserAction,
  dataDetectorTypes,
  incognito,
  decelerationRate: decelerationRateProp,
  onShouldStartLoadWithRequest: onShouldStartLoadWithRequestProp,
  removeIosKeyboardObserver,
  children,
  ...otherProps
}: IOSWebViewProps & {
  children?: import("svelte").Snippet;
} = $props();
let originWhitelist = $derived.by(() => _originWhitelist === void 0 ? defaultOriginWhitelist : _originWhitelist);
const webViewRef: {
  current: import("@symbiote-native/svelte").IHostInstance | null;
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
const handle = {
  goForward: () => webViewRef.current && Commands.goForward(webViewRef.current),
  goBack: () => webViewRef.current && Commands.goBack(webViewRef.current),
  reload: () => {
    _useWebViewLogic.current.setViewState('LOADING');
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
export const goForward = handle.goForward;
export const goBack = handle.goBack;
export const reload = handle.reload;
export const stopLoading = handle.stopLoading;
export const postMessage = handle.postMessage;
export const injectJavaScript = handle.injectJavaScript;
export const requestFocus = handle.requestFocus;
export const clearCache = handle.clearCache;
useWarnIfChanges({
  get current() {
    return allowsInlineMediaPlayback;
  }
}, 'allowsInlineMediaPlayback');
useWarnIfChanges({
  get current() {
    return allowsPictureInPictureMediaPlayback;
  }
}, 'allowsPictureInPictureMediaPlayback');
useWarnIfChanges({
  get current() {
    return allowsAirPlayForMediaPlayback;
  }
}, 'allowsAirPlayForMediaPlayback');
useWarnIfChanges({
  get current() {
    return incognito;
  }
}, 'incognito');
useWarnIfChanges({
  get current() {
    return mediaPlaybackRequiresUserAction;
  }
}, 'mediaPlaybackRequiresUserAction');
useWarnIfChanges({
  get current() {
    return dataDetectorTypes;
  }
}, 'dataDetectorTypes');
useWarnIfChanges({
  get current() {
    return removeIosKeyboardObserver;
  }
}, 'removeIosKeyboardObserver');
const otherView = $derived.by(() => {
  const _lastErrorEvent = _useWebViewLogic.current.lastErrorEvent;
  const _viewState = _useWebViewLogic.current.viewState;
  let otherView = null;
  if (_viewState === 'LOADING') {
    otherView = (renderLoading || defaultRenderLoading)();
  } else if (_viewState === 'ERROR') {
    invariant(_lastErrorEvent != null, 'lastErrorEvent expected to be non-null');
    otherView = (renderError || defaultRenderError)(_lastErrorEvent?.domain, _lastErrorEvent?.code ?? 0, _lastErrorEvent?.description ?? '');
  }
  return otherView;
});
const webViewStyles = $derived.by(() => [styles.container, styles.webView, style]);
const webViewContainerStyle = $derived.by(() => [styles.container, containerStyle]);
const decelerationRate = $derived.by(() => processDecelerationRate(decelerationRateProp));
const NativeWebView = $derived.by(() => nativeConfig?.component || "RNCWebView");
const sourceResolved = $derived.by(() => resolveAssetSource(source));
const newSource = $derived.by(() => typeof sourceResolved === 'object' ? Object.entries(sourceResolved as WebViewSourceUri).reduce((prev, [currKey, currValue]) => {
  return {
    ...prev,
    [currKey]: currKey === 'headers' && currValue && typeof currValue === 'object' ? Object.entries(currValue).map(([key, value]) => {
      return {
        name: key,
        value
      };
    }) : currValue
  };
}, {}) : sourceResolved);
</script>

<view style={webViewContainerStyle}>
  <svelte:element this={NativeWebView} {@attach hostProps({
  key: "webViewKey",
  ...otherProps,
  fraudulentWebsiteWarningEnabled: fraudulentWebsiteWarningEnabled,
  javaScriptEnabled: javaScriptEnabled,
  cacheEnabled: cacheEnabled,
  useSharedProcessPool: useSharedProcessPool,
  textInteractionEnabled: textInteractionEnabled,
  decelerationRate: decelerationRate,
  messagingEnabled: typeof onMessageProp === 'function',
  messagingModuleName: "",
  onLoadingError: _useWebViewLogic.current.onLoadingError,
  onLoadingFinish: _useWebViewLogic.current.onLoadingFinish,
  onLoadingProgress: _useWebViewLogic.current.onLoadingProgress,
  onFileDownload: onFileDownload,
  onLoadingStart: _useWebViewLogic.current.onLoadingStart,
  onHttpError: _useWebViewLogic.current.onHttpError,
  onMessage: _useWebViewLogic.current.onMessage,
  onOpenWindow: onOpenWindowProp && _useWebViewLogic.current.onOpenWindow,
  hasOnOpenWindowEvent: onOpenWindowProp !== undefined,
  onShouldStartLoadWithRequest: _useWebViewLogic.current.onShouldStartLoadWithRequest,
  onContentProcessDidTerminate: _useWebViewLogic.current.onContentProcessDidTerminate,
  injectedJavaScript: injectedJavaScript,
  injectedJavaScriptBeforeContentLoaded: injectedJavaScriptBeforeContentLoaded,
  injectedJavaScriptForMainFrameOnly: injectedJavaScriptForMainFrameOnly,
  injectedJavaScriptBeforeContentLoadedForMainFrameOnly: injectedJavaScriptBeforeContentLoadedForMainFrameOnly,
  injectedJavaScriptObject: JSON.stringify(injectedJavaScriptObject),
  dataDetectorTypes: !dataDetectorTypes || Array.isArray(dataDetectorTypes) ? dataDetectorTypes : [dataDetectorTypes],
  allowsAirPlayForMediaPlayback: allowsAirPlayForMediaPlayback,
  allowsInlineMediaPlayback: allowsInlineMediaPlayback,
  allowsPictureInPictureMediaPlayback: allowsPictureInPictureMediaPlayback,
  incognito: incognito,
  mediaPlaybackRequiresUserAction: mediaPlaybackRequiresUserAction,
  removeIosKeyboardObserver: removeIosKeyboardObserver,
  newSource: newSource,
  style: webViewStyles,
  hasOnFileDownload: !!onFileDownload,
  source: sourceResolved,
  ...nativeConfig?.props
})} {@attach (node: import('@symbiote-native/svelte').IHostInstance) => { webViewRef.current = node; }}>
    {@render children?.()}
  </svelte:element>
  <DrawNode value={otherView} />
</view>
