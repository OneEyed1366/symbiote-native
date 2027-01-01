import { registerCallableModule as reactNativeRegisterCallableModule } from 'react-native';
import { hostInstance } from '@symbiote-native/vue/port-runtime';
import { runEffect } from '@symbiote-native/vue/port-runtime';
import { computed, defineComponent, h } from '@vue/runtime-core';
import type { VNode } from '@vue/runtime-core';





import { type ImageSourcePropType } from 'react-native';import { Image } from "@symbiote-native/vue";

import BatchedBridge from 'react-native/Libraries/BatchedBridge/BatchedBridge';
import EventEmitter from 'react-native/Libraries/vendor/emitter/EventEmitter';

import invariant from 'invariant';

import { Commands } from './RNCWebViewNativeComponent';const RNCWebView = "RNCWebView";
import RNCWebViewModule from '../core/NativeRNCWebViewModule';
import {
  defaultOriginWhitelist,
  defaultRenderError,
  defaultRenderLoading,
  useWebViewLogic } from
'./WebViewShared';
import {

  type WebViewSourceUri,
  type WebViewMessageEvent,
  type ShouldStartLoadRequestEvent } from
'./WebViewTypes';

import styles from '../core/WebView.styles';

const resolveAssetSource = (source: ImageSourcePropType) => Image.resolveAssetSource(source);

const directEventEmitter = new EventEmitter();

const registerCallableModule: (name: string, module: object) => void =



reactNativeRegisterCallableModule ??
BatchedBridge.registerCallableModule.bind(BatchedBridge);

registerCallableModule('RNCWebViewMessagingModule', {
  onShouldStartLoadWithRequest: (
  event: ShouldStartLoadRequestEvent & {messagingModuleName?: string;}) =>
  {
    directEventEmitter.emit('onShouldStartLoadWithRequest', event);
  },
  onMessage: (event: WebViewMessageEvent & {messagingModuleName?: string;}) => {
    directEventEmitter.emit('onMessage', event);
  }
});




let uniqueRef = 0;const WebViewComponent = defineComponent((props, { slots, expose, attrs: _attrs }) =>









































{const otherProps: Record<string, unknown> = _attrs;const
  messagingModuleName: string = `WebViewMessageHandler${uniqueRef += 1}`;const
  webViewRef: {current: import("@symbiote-native/vue").IHostInstance | null;} = { current: null };const

  onShouldStartLoadWithRequestCallback =
  (shouldStart: boolean, url: string, lockIdentifier?: number) => {
    if (lockIdentifier) {
      RNCWebViewModule.shouldStartLoadWithLockIdentifier(shouldStart, lockIdentifier);
    } else if (shouldStart && webViewRef.current) {
      Commands.loadUrl(webViewRef.current, url);
    }
  };const



  _useWebViewLogic =













  useWebViewLogic({
    onNavigationStateChange: props.onNavigationStateChange,
    onLoad: props.onLoad,
    onError: props.onError,
    onHttpErrorProp: props.onHttpError,
    onLoadSubResourceError: props.onLoadSubResourceError,
    onLoadEnd: props.onLoadEnd,
    onLoadProgress: props.onLoadProgress,
    onLoadStart: props.onLoadStart,
    onRenderProcessGoneProp: props.onRenderProcessGone,
    onMessageProp: props.onMessage,
    onOpenWindowProp: props.onOpenWindow,
    startInLoadingState: props.startInLoadingState,
    originWhitelist: props.originWhitelist === undefined ? defaultOriginWhitelist : props.originWhitelist,
    onShouldStartLoadWithRequestProp: props.onShouldStartLoadWithRequest,
    onShouldStartLoadWithRequestCallback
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
    clearFormData: () => webViewRef.current && Commands.clearFormData(webViewRef.current),
    clearCache: (includeDiskFiles: boolean) =>
    webViewRef.current && Commands.clearCache(webViewRef.current, includeDiskFiles),
    clearHistory: () => webViewRef.current && Commands.clearHistory(webViewRef.current)
  };expose(handle);



  runEffect(() => {
    const onShouldStartLoadWithRequestSubscription = directEventEmitter.addListener(
      'onShouldStartLoadWithRequest',
      (
      event: ShouldStartLoadRequestEvent & {
        messagingModuleName?: string;
      }) =>
      {
        if (event.messagingModuleName === messagingModuleName) {

          const { messagingModuleName: _, ...rest } = event;
          _useWebViewLogic.value.onShouldStartLoadWithRequest(rest);
        }
      }
    );

    const onMessageSubscription = directEventEmitter.addListener(
      'onMessage',
      (event: WebViewMessageEvent & {messagingModuleName?: string;}) => {
        if (event.messagingModuleName === messagingModuleName) {

          const { messagingModuleName: _, ...rest } = event;
          _useWebViewLogic.value.onMessage(rest);
        }
      }
    );

    return () => {
      onShouldStartLoadWithRequestSubscription.remove();
      onMessageSubscription.remove();
    };
  }, [() => messagingModuleName, () => _useWebViewLogic.value.onMessage, () => _useWebViewLogic.value.onShouldStartLoadWithRequest]);const otherView = computed(() => {const _lastErrorEvent = _useWebViewLogic.value.lastErrorEvent;const _viewState = _useWebViewLogic.value.viewState;

    let otherView: VNode | undefined;
    if (_viewState === 'LOADING') {
      otherView = (props.renderLoading || defaultRenderLoading)();
    } else if (_viewState === 'ERROR') {
      invariant(_lastErrorEvent != null, 'lastErrorEvent expected to be non-null');
      if (_lastErrorEvent) {
        otherView = (props.renderError || defaultRenderError)(
          _lastErrorEvent.domain,
          _lastErrorEvent.code,
          _lastErrorEvent.description
        );
      }
    }return otherView;});const

  webViewStyles = computed(() => [styles.container, styles.webView, props.style]);const
  webViewContainerStyle = computed(() => [styles.container, props.containerStyle]);runEffect(() => {

    if (typeof props.source !== 'number' && props.source && 'method' in props.source) {
      if (props.source.method === 'POST' && props.source.headers) {
        console.warn('WebView: `source.headers` is not supported when using POST.');
      } else if (props.source.method === 'GET' && props.source.body) {
        console.warn('WebView: `source.body` is not supported when using GET.');
      }
    }}, [() => props.source]);const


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

    "webViewKey", ...otherProps, ...{ onScroll: props.onScroll }, messagingEnabled:

    typeof props.onMessage === 'function', messagingModuleName:
    messagingModuleName, hasOnScroll:
    !!props.onScroll, onLoadingError: _useWebViewLogic.value.onLoadingError, onLoadingSubResourceError: _useWebViewLogic.value.onLoadingSubResourceError, onLoadingFinish: _useWebViewLogic.value.onLoadingFinish, onLoadingProgress: _useWebViewLogic.value.onLoadingProgress, onLoadingStart: _useWebViewLogic.value.onLoadingStart, onHttpError: _useWebViewLogic.value.onHttpError, onRenderProcessGone: _useWebViewLogic.value.onRenderProcessGone, onMessage: _useWebViewLogic.value.onMessage, onOpenWindow: _useWebViewLogic.value.onOpenWindow, hasOnOpenWindowEvent:









    props.onOpenWindow !== undefined, onShouldStartLoadWithRequest: _useWebViewLogic.value.onShouldStartLoadWithRequest, source: sourceResolved.value, newSource: newSource.value, style: webViewStyles.value, overScrollMode: props.overScrollMode === undefined ? 'always' : props.overScrollMode, javaScriptEnabled: props.javaScriptEnabled === undefined ? true : props.javaScriptEnabled, thirdPartyCookiesEnabled: props.thirdPartyCookiesEnabled === undefined ? true : props.thirdPartyCookiesEnabled, scalesPageToFit: props.scalesPageToFit === undefined ? true : props.scalesPageToFit, allowsFullscreenVideo: props.allowsFullscreenVideo === undefined ? false : props.allowsFullscreenVideo, allowFileAccess: props.allowFileAccess === undefined ? false : props.allowFileAccess, saveFormDataDisabled: props.saveFormDataDisabled === undefined ? false : props.saveFormDataDisabled, cacheEnabled: props.cacheEnabled === undefined ? true : props.cacheEnabled, androidLayerType: props.androidLayerType === undefined ? 'none' : props.androidLayerType, setSupportMultipleWindows: props.setSupportMultipleWindows === undefined ? true : props.setSupportMultipleWindows, setBuiltInZoomControls: props.setBuiltInZoomControls === undefined ? true : props.setBuiltInZoomControls, setDisplayZoomControls: props.setDisplayZoomControls === undefined ? false : props.setDisplayZoomControls, nestedScrollEnabled: props.nestedScrollEnabled === undefined ? false : props.nestedScrollEnabled, injectedJavaScriptObject:




















    JSON.stringify(props.injectedJavaScriptObject), ...
    props.nativeConfig?.props, ref: (node) => {webViewRef.current = hostInstance(node) ?? null;} }, [slots.default?.()]));return () =>




  h('view', { style: webViewContainerStyle.value }, [webView.value, otherView.value]);

}, { name: "WebViewComponent", props: ["overScrollMode", "javaScriptEnabled", "thirdPartyCookiesEnabled", "scalesPageToFit", "allowsFullscreenVideo", "allowFileAccess", "saveFormDataDisabled", "cacheEnabled", "androidLayerType", "originWhitelist", "setSupportMultipleWindows", "setBuiltInZoomControls", "setDisplayZoomControls", "nestedScrollEnabled", "startInLoadingState", "onNavigationStateChange", "onLoadStart", "onError", "onLoad", "onLoadEnd", "onLoadSubResourceError", "onLoadProgress", "onHttpError", "onRenderProcessGone", "onMessage", "onOpenWindow", "renderLoading", "renderError", "style", "containerStyle", "source", "nativeConfig", "onShouldStartLoadWithRequest", "injectedJavaScriptObject", "onScroll"], inheritAttrs: false });


const isFileUploadSupported = async () => true;

const WebView = Object.assign(WebViewComponent, { isFileUploadSupported });

export default WebView;
