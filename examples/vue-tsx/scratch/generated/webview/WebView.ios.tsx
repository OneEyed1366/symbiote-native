import { hostInstance } from './host-instance';
import { runEffect } from './effect';
import { computed, defineComponent, h } from '@vue/runtime-core';
import type { ComputedRef } from '@vue/runtime-core';import { type ImageSourcePropType } from 'react-native';import { Image } from "@symbiote-native/vue";import invariant from 'invariant';
import { Commands } from './RNCWebViewNativeComponent';const RNCWebView = "RNCWebView";
import RNCWebViewModule from './NativeRNCWebViewModule';

import {
  defaultOriginWhitelist,
  defaultRenderError,
  defaultRenderLoading,
  useWebViewLogic } from
'./WebViewShared';
import { type DecelerationRateConstant, type WebViewSourceUri } from './WebViewTypes';

import styles from './WebView.styles';

const resolveAssetSource = (source: ImageSourcePropType) => Image.resolveAssetSource(source);
const processDecelerationRate = (
decelerationRate: DecelerationRateConstant | number | undefined) =>
{
  let newDecelerationRate = decelerationRate;
  if (newDecelerationRate === 'normal') {
    newDecelerationRate = 0.998;
  } else if (newDecelerationRate === 'fast') {
    newDecelerationRate = 0.99;
  }
  return newDecelerationRate;
};function useWarnIfChanges


<T extends unknown>(value: ComputedRef<T>, name: string) {
  const ref = { current: value.value };runEffect(() => {const _value = value.value;
    if (ref.current !== _value) {
      console.warn(`Changes to property ${name} do nothing after the initial render.`);
      ref.current = _value;
    }}, [() => value.value]);
}const WebViewComponent = defineComponent((props, { slots, expose, attrs: _attrs }) =>













































{const otherProps: Record<string, unknown> = _attrs;const
  webViewRef: {current: import("@symbiote-native/vue").IHostInstance | null;} = { current: null };const

  onShouldStartLoadWithRequestCallback =
  (shouldStart: boolean, _url: string, lockIdentifier = 0) => {
    RNCWebViewModule.shouldStartLoadWithLockIdentifier(shouldStart, lockIdentifier);
  };const



  _useWebViewLogic =












  useWebViewLogic({
    onNavigationStateChange: props.onNavigationStateChange,
    onLoad: props.onLoad,
    onError: props.onError,
    onHttpErrorProp: props.onHttpError,
    onLoadEnd: props.onLoadEnd,
    onLoadProgress: props.onLoadProgress,
    onLoadStart: props.onLoadStart,
    onMessageProp: props.onMessage,
    onOpenWindowProp: props.onOpenWindow,
    startInLoadingState: props.startInLoadingState,
    originWhitelist: props.originWhitelist === undefined ? defaultOriginWhitelist : props.originWhitelist,
    onShouldStartLoadWithRequestProp: props.onShouldStartLoadWithRequest,
    onShouldStartLoadWithRequestCallback,
    onContentProcessDidTerminateProp: props.onContentProcessDidTerminate
  });const handle =



  {
    goForward: () => webViewRef.current && Commands.goForward(webViewRef.current),
    goBack: () => webViewRef.current && Commands.goBack(webViewRef.current),
    reload: () => {
      _useWebViewLogic.value.setViewState('LOADING');
      if (webViewRef.current) {
        Commands.reload(webViewRef.current);
      }
    },
    stopLoading: () => webViewRef.current && Commands.stopLoading(webViewRef.current),
    postMessage: (data: string) =>
    webViewRef.current && Commands.postMessage(webViewRef.current, data),
    injectJavaScript: (data: string) =>
    webViewRef.current && Commands.injectJavaScript(webViewRef.current, data),
    requestFocus: () => webViewRef.current && Commands.requestFocus(webViewRef.current),
    clearCache: (includeDiskFiles: boolean) =>
    webViewRef.current && Commands.clearCache(webViewRef.current, includeDiskFiles)
  };expose(handle);



  useWarnIfChanges(computed(() => props.allowsInlineMediaPlayback), 'allowsInlineMediaPlayback');
  useWarnIfChanges(computed(() => props.allowsPictureInPictureMediaPlayback === undefined ? true : props.allowsPictureInPictureMediaPlayback), 'allowsPictureInPictureMediaPlayback');
  useWarnIfChanges(computed(() => props.allowsAirPlayForMediaPlayback), 'allowsAirPlayForMediaPlayback');
  useWarnIfChanges(computed(() => props.incognito), 'incognito');
  useWarnIfChanges(computed(() => props.mediaPlaybackRequiresUserAction), 'mediaPlaybackRequiresUserAction');
  useWarnIfChanges(computed(() => props.dataDetectorTypes), 'dataDetectorTypes');
  useWarnIfChanges(computed(() => props.removeIosKeyboardObserver), 'removeIosKeyboardObserver');const otherView = computed(() => {const _lastErrorEvent = _useWebViewLogic.value.lastErrorEvent;const _viewState = _useWebViewLogic.value.viewState;

    let otherView = null;
    if (_viewState === 'LOADING') {
      otherView = (props.renderLoading || defaultRenderLoading)();
    } else if (_viewState === 'ERROR') {
      invariant(_lastErrorEvent != null, 'lastErrorEvent expected to be non-null');
      otherView = (props.renderError || defaultRenderError)(
        _lastErrorEvent?.domain,
        _lastErrorEvent?.code ?? 0,
        _lastErrorEvent?.description ?? ''
      );
    }return otherView;});const

  webViewStyles = computed(() => [styles.container, styles.webView, props.style]);const
  webViewContainerStyle = computed(() => [styles.container, props.containerStyle]);const

  decelerationRate = computed(() => processDecelerationRate(props.decelerationRate));const


  NativeWebView = computed(() => props.nativeConfig?.component || RNCWebView);const


  sourceResolved = computed(() => resolveAssetSource(props.source as ImageSourcePropType));const
  newSource = computed(() =>
  typeof sourceResolved.value === 'object' ?
  Object.entries(sourceResolved.value as WebViewSourceUri).reduce(
    (prev, [currKey, currValue]) => {
      return {
        ...prev,
        [currKey]:
        currKey === 'headers' && currValue && typeof currValue === 'object' ?
        Object.entries(currValue).map(([key, value]) => {
          return {
            name: key,
            value
          };
        }) :
        currValue
      };
    },
    {}
  ) : sourceResolved.value);const


  webView = computed(() => h(NativeWebView.value, { key:

    "webViewKey", ...otherProps, fraudulentWebsiteWarningEnabled: props.fraudulentWebsiteWarningEnabled === undefined ? true : props.fraudulentWebsiteWarningEnabled, javaScriptEnabled: props.javaScriptEnabled === undefined ? true : props.javaScriptEnabled, cacheEnabled: props.cacheEnabled === undefined ? true : props.cacheEnabled, useSharedProcessPool: props.useSharedProcessPool === undefined ? true : props.useSharedProcessPool, textInteractionEnabled: props.textInteractionEnabled === undefined ? true : props.textInteractionEnabled, decelerationRate: decelerationRate.value, messagingEnabled:







    typeof props.onMessage === 'function', messagingModuleName:
    "", onLoadingError: _useWebViewLogic.value.onLoadingError, onLoadingFinish: _useWebViewLogic.value.onLoadingFinish, onLoadingProgress: _useWebViewLogic.value.onLoadingProgress, onFileDownload: props.onFileDownload, onLoadingStart: _useWebViewLogic.value.onLoadingStart, onHttpError: _useWebViewLogic.value.onHttpError, onMessage: _useWebViewLogic.value.onMessage, onOpenWindow:







    props.onOpenWindow && _useWebViewLogic.value.onOpenWindow, hasOnOpenWindowEvent:
    props.onOpenWindow !== undefined, onShouldStartLoadWithRequest: _useWebViewLogic.value.onShouldStartLoadWithRequest, onContentProcessDidTerminate: _useWebViewLogic.value.onContentProcessDidTerminate, injectedJavaScript: props.injectedJavaScript, injectedJavaScriptBeforeContentLoaded: props.injectedJavaScriptBeforeContentLoaded, injectedJavaScriptForMainFrameOnly: props.injectedJavaScriptForMainFrameOnly === undefined ? true : props.injectedJavaScriptForMainFrameOnly, injectedJavaScriptBeforeContentLoadedForMainFrameOnly: props.injectedJavaScriptBeforeContentLoadedForMainFrameOnly === undefined ? true : props.injectedJavaScriptBeforeContentLoadedForMainFrameOnly, injectedJavaScriptObject:








    JSON.stringify(props.injectedJavaScriptObject), dataDetectorTypes:

    !props.dataDetectorTypes || Array.isArray(props.dataDetectorTypes) ? props.dataDetectorTypes :

    [props.dataDetectorTypes], allowsAirPlayForMediaPlayback: props.allowsAirPlayForMediaPlayback, allowsInlineMediaPlayback: props.allowsInlineMediaPlayback, allowsPictureInPictureMediaPlayback: props.allowsPictureInPictureMediaPlayback === undefined ? true : props.allowsPictureInPictureMediaPlayback, incognito: props.incognito, mediaPlaybackRequiresUserAction: props.mediaPlaybackRequiresUserAction, removeIosKeyboardObserver: props.removeIosKeyboardObserver, newSource: newSource.value, style: webViewStyles.value, hasOnFileDownload:









    !!props.onFileDownload, source: sourceResolved.value, ...



    props.nativeConfig?.props, ref: (node) => {webViewRef.current = hostInstance(node) ?? null;} }, [slots.default?.()]));return () =>




  <view style={webViewContainerStyle.value}>
        {webView.value}
        {otherView.value}
      </view>;

}, { name: "WebViewComponent", props: ["fraudulentWebsiteWarningEnabled", "javaScriptEnabled", "cacheEnabled", "originWhitelist", "useSharedProcessPool", "textInteractionEnabled", "injectedJavaScript", "injectedJavaScriptBeforeContentLoaded", "injectedJavaScriptForMainFrameOnly", "injectedJavaScriptBeforeContentLoadedForMainFrameOnly", "injectedJavaScriptObject", "startInLoadingState", "onNavigationStateChange", "onLoadStart", "onError", "onLoad", "onLoadEnd", "onLoadProgress", "onContentProcessDidTerminate", "onFileDownload", "onHttpError", "onMessage", "onOpenWindow", "renderLoading", "renderError", "style", "containerStyle", "source", "nativeConfig", "allowsInlineMediaPlayback", "allowsPictureInPictureMediaPlayback", "allowsAirPlayForMediaPlayback", "mediaPlaybackRequiresUserAction", "dataDetectorTypes", "incognito", "decelerationRate", "onShouldStartLoadWithRequest", "removeIosKeyboardObserver"], inheritAttrs: false });



const isFileUploadSupported: () => Promise<boolean> = async () => true;

const WebView = Object.assign(WebViewComponent, { isFileUploadSupported });

export default WebView;
