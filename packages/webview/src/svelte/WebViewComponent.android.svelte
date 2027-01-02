<script module lang="ts">
let uniqueRef = 0;
</script>

<script lang="ts">
import type { Snippet } from 'svelte';
import { hostProps } from '@symbiote-native/svelte/native-view-bridge';
import { DrawNode } from '@symbiote-native/svelte/port-runtime';
import { runEffect } from '@symbiote-native/svelte/port-runtime';
import { Commands } from './RNCWebViewNativeComponent';
import './RNCWebViewNativeComponent';
import RNCWebViewModule from '../core/NativeRNCWebViewModule';
import { defaultOriginWhitelist } from './WebViewShared.runes.svelte';
import { defaultRenderError } from './WebViewShared.runes.svelte';
import { defaultRenderLoading } from './WebViewShared.runes.svelte';
import invariant from 'invariant';
import styles from '../core/WebView.styles';
import { useWebViewLogic } from './WebViewShared.runes.svelte';
import { directEventEmitter, resolveAssetSource } from './WebView.android';
import type { AndroidWebViewProps } from './WebViewTypes';
import type { ShouldStartLoadRequestEvent } from './WebViewTypes';
import type { WebViewMessageEvent } from './WebViewTypes';
import type { WebViewSourceUri } from './WebViewTypes';

let {
  overScrollMode = 'always',
  javaScriptEnabled = true,
  thirdPartyCookiesEnabled = true,
  scalesPageToFit = true,
  allowsFullscreenVideo = false,
  allowFileAccess = false,
  saveFormDataDisabled = false,
  cacheEnabled = true,
  androidLayerType = 'none',
  originWhitelist: _originWhitelist,
  setSupportMultipleWindows = true,
  setBuiltInZoomControls = true,
  setDisplayZoomControls = false,
  nestedScrollEnabled = false,
  startInLoadingState,
  onNavigationStateChange,
  onLoadStart,
  onError,
  onLoad,
  onLoadEnd,
  onLoadSubResourceError,
  onLoadProgress,
  onHttpError: onHttpErrorProp,
  onRenderProcessGone: onRenderProcessGoneProp,
  onMessage: onMessageProp,
  onOpenWindow: onOpenWindowProp,
  renderLoading,
  renderError,
  style,
  containerStyle,
  source,
  nativeConfig,
  onShouldStartLoadWithRequest: onShouldStartLoadWithRequestProp,
  injectedJavaScriptObject,
  children,
  ...otherProps
}: AndroidWebViewProps & {
  children?: import("svelte").Snippet;
} = $props();
let originWhitelist = $derived.by(() => _originWhitelist === void 0 ? defaultOriginWhitelist : _originWhitelist);
const messagingModuleName: string = `WebViewMessageHandler${uniqueRef += 1}`;
const webViewRef: {
  current: import("@symbiote-native/svelte").IHostInstance | null;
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
  clearFormData: () => webViewRef.current && Commands.clearFormData(webViewRef.current),
  clearCache: (includeDiskFiles: boolean) => webViewRef.current && Commands.clearCache(webViewRef.current, includeDiskFiles),
  clearHistory: () => webViewRef.current && Commands.clearHistory(webViewRef.current)
};
export const goForward = handle.goForward;
export const goBack = handle.goBack;
export const reload = handle.reload;
export const stopLoading = handle.stopLoading;
export const postMessage = handle.postMessage;
export const injectJavaScript = handle.injectJavaScript;
export const requestFocus = handle.requestFocus;
export const clearFormData = handle.clearFormData;
export const clearCache = handle.clearCache;
export const clearHistory = handle.clearHistory;
runEffect(() => {
  const onShouldStartLoadWithRequestSubscription = directEventEmitter.addListener('onShouldStartLoadWithRequest', (event: ShouldStartLoadRequestEvent & {
    messagingModuleName?: string;
  }) => {
    if (event.messagingModuleName === messagingModuleName) {
      const {
        messagingModuleName: _,
        ...rest
      } = event;
      _useWebViewLogic.current.onShouldStartLoadWithRequest(rest);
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
      _useWebViewLogic.current.onMessage(rest);
    }
  });
  return () => {
    onShouldStartLoadWithRequestSubscription.remove();
    onMessageSubscription.remove();
  };
}, [() => messagingModuleName, () => _useWebViewLogic.current.onMessage, () => _useWebViewLogic.current.onShouldStartLoadWithRequest]);
const otherView = $derived.by(() => {
  const _lastErrorEvent = _useWebViewLogic.current.lastErrorEvent;
  const _viewState = _useWebViewLogic.current.viewState;
  let otherView: Snippet | {
    type: string | object;
    props: object;
    children?: unknown;
  } | undefined;
  if (_viewState === 'LOADING') {
    otherView = (renderLoading || defaultRenderLoading)();
  } else if (_viewState === 'ERROR') {
    invariant(_lastErrorEvent != null, 'lastErrorEvent expected to be non-null');
    if (_lastErrorEvent) {
      otherView = (renderError || defaultRenderError)(_lastErrorEvent.domain, _lastErrorEvent.code, _lastErrorEvent.description);
    }
  }
  return otherView;
});
const webViewStyles = $derived.by(() => [styles.container, styles.webView, style]);
const webViewContainerStyle = $derived.by(() => [styles.container, containerStyle]);
runEffect(() => {
  if (typeof source !== 'number' && source && 'method' in source) {
    if (source.method === 'POST' && source.headers) {
      console.warn('WebView: `source.headers` is not supported when using POST.');
    } else if (source.method === 'GET' && source.body) {
      console.warn('WebView: `source.body` is not supported when using GET.');
    }
  }
}, [() => source]);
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
  messagingEnabled: typeof onMessageProp === 'function',
  messagingModuleName: messagingModuleName,
  hasOnScroll: !!otherProps.onScroll,
  onLoadingError: _useWebViewLogic.current.onLoadingError,
  onLoadingSubResourceError: _useWebViewLogic.current.onLoadingSubResourceError,
  onLoadingFinish: _useWebViewLogic.current.onLoadingFinish,
  onLoadingProgress: _useWebViewLogic.current.onLoadingProgress,
  onLoadingStart: _useWebViewLogic.current.onLoadingStart,
  onHttpError: _useWebViewLogic.current.onHttpError,
  onRenderProcessGone: _useWebViewLogic.current.onRenderProcessGone,
  onMessage: _useWebViewLogic.current.onMessage,
  onOpenWindow: _useWebViewLogic.current.onOpenWindow,
  hasOnOpenWindowEvent: onOpenWindowProp !== undefined,
  onShouldStartLoadWithRequest: _useWebViewLogic.current.onShouldStartLoadWithRequest,
  source: sourceResolved,
  newSource: newSource,
  style: webViewStyles,
  overScrollMode: overScrollMode,
  javaScriptEnabled: javaScriptEnabled,
  thirdPartyCookiesEnabled: thirdPartyCookiesEnabled,
  scalesPageToFit: scalesPageToFit,
  allowsFullscreenVideo: allowsFullscreenVideo,
  allowFileAccess: allowFileAccess,
  saveFormDataDisabled: saveFormDataDisabled,
  cacheEnabled: cacheEnabled,
  androidLayerType: androidLayerType,
  setSupportMultipleWindows: setSupportMultipleWindows,
  setBuiltInZoomControls: setBuiltInZoomControls,
  setDisplayZoomControls: setDisplayZoomControls,
  nestedScrollEnabled: nestedScrollEnabled,
  injectedJavaScriptObject: JSON.stringify(injectedJavaScriptObject),
  ...nativeConfig?.props
})} {@attach (node: import('@symbiote-native/svelte').IHostInstance) => { webViewRef.current = node; }}>
    {@render children?.()}
  </svelte:element>
  <DrawNode value={otherView} />
</view>
