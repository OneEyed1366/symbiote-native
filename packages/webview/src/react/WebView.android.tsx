import { registerCallableModule as reactNativeRegisterCallableModule } from 'react-native';
import { createElement } from "react";import {
  forwardRef,
  type ReactElement,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef } from
'react';

import { type ImageSourcePropType } from 'react-native';import { Image } from "@symbiote-native/react";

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
  type AndroidWebViewProps,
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




// Keep source conversion and loading views apart so the event lifecycle stays readable
function prepareSource(source: AndroidWebViewProps['source']) {
  const postMethod: string = 'POST';
  const getMethod: string = 'GET';
  const headersKey: string = 'headers';
  if (typeof source !== 'number' && source && 'method' in source) {
    if (source.method === postMethod && source.headers) {
      console.warn('WebView: `source.headers` is not supported when using POST.');
    } else if (source.method === getMethod && source.body) {
      console.warn('WebView: `source.body` is not supported when using GET.');
    }
  }
  const sourceResolved = resolveAssetSource(source as ImageSourcePropType);
  const newSource = typeof sourceResolved === 'object' && sourceResolved !== null
    ? Object.fromEntries(Object.entries(sourceResolved as WebViewSourceUri).map(([key, value]) => [
        key,
        key === headersKey && value && typeof value === 'object'
          ? Object.entries(value).map(([name, headerValue]) => ({ name, value: headerValue }))
          : value,
      ]))
    : sourceResolved;
  return { sourceResolved, newSource };
}

function renderOverlay({ viewState, lastErrorEvent, renderLoading, renderError }: {
  viewState: ReturnType<typeof useWebViewLogic>['viewState'];
  lastErrorEvent: ReturnType<typeof useWebViewLogic>['lastErrorEvent'];
  renderLoading: AndroidWebViewProps['renderLoading'];
  renderError: AndroidWebViewProps['renderError'];
}): ReactElement | undefined {
  const loadingState: string = 'LOADING';
  const errorState: string = 'ERROR';
  if (viewState === loadingState) return (renderLoading || defaultRenderLoading)();
  if (viewState !== errorState) return undefined;
  invariant(lastErrorEvent != null, 'lastErrorEvent expected to be non-null');
  return (renderError || defaultRenderError)(
    lastErrorEvent.domain, lastErrorEvent.code, lastErrorEvent.description,
  );
}

let uniqueRef = 0;

const WebViewComponent = forwardRef<unknown, AndroidWebViewProps>(
  (
  {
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
    ...otherProps
  },
  ref) =>
  {
    const webViewRef = useRef<import("@symbiote-native/react").IHostInstance | null>(null);

    const onShouldStartLoadWithRequestCallback = useCallback(
      (shouldStart: boolean, url: string, lockIdentifier?: number) => {
        if (lockIdentifier) {
          RNCWebViewModule.shouldStartLoadWithLockIdentifier(shouldStart, lockIdentifier);
        } else if (shouldStart && webViewRef.current) {
          Commands.loadUrl(webViewRef.current, url);
        }
      },
      []
    );

    const {
      onLoadingStart,
      onShouldStartLoadWithRequest,
      onMessage,
      viewState,
      setViewState,
      lastErrorEvent,
      onHttpError,
      onLoadingError,
      onLoadingSubResourceError,
      onLoadingFinish,
      onLoadingProgress,
      onOpenWindow,
      onRenderProcessGone
    } = useWebViewLogic({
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

    useImperativeHandle(
      ref,
      () => ({
        goForward: () => webViewRef.current && Commands.goForward(webViewRef.current),
        goBack: () => webViewRef.current && Commands.goBack(webViewRef.current),
        reload: () => {
          setViewState('LOADING');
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
      }),
      [setViewState, webViewRef]
    );

    const messagingModuleName = useRef<string>(`WebViewMessageHandler${uniqueRef += 1}`).current;
    useEffect(() => {
      const onShouldStartLoadWithRequestSubscription = directEventEmitter.addListener(
        'onShouldStartLoadWithRequest',
        (
        event: ShouldStartLoadRequestEvent & {
          messagingModuleName?: string;
        }) =>
        {
          if (event.messagingModuleName === messagingModuleName) {

            const { messagingModuleName: _, ...rest } = event;
            onShouldStartLoadWithRequest(rest);
          }
        }
      );

      const onMessageSubscription = directEventEmitter.addListener(
        'onMessage',
        (event: WebViewMessageEvent & {messagingModuleName?: string;}) => {
          if (event.messagingModuleName === messagingModuleName) {

            const { messagingModuleName: _, ...rest } = event;
            onMessage(rest);
          }
        }
      );

      return () => {
        onShouldStartLoadWithRequestSubscription.remove();
        onMessageSubscription.remove();
      };
    }, [messagingModuleName, onMessage, onShouldStartLoadWithRequest]);

    const { sourceResolved, newSource } = prepareSource(source);
    const NativeWebView = nativeConfig?.component as typeof RNCWebView | undefined || RNCWebView;

    const webView = createElement(NativeWebView, { key:

      "webViewKey", ...
      otherProps, messagingEnabled:
      typeof onMessageProp === 'function', messagingModuleName:
      messagingModuleName, hasOnScroll:
      !!otherProps.onScroll, onLoadingError:
      onLoadingError, onLoadingSubResourceError:
      onLoadingSubResourceError, onLoadingFinish:
      onLoadingFinish, onLoadingProgress:
      onLoadingProgress, onLoadingStart:
      onLoadingStart, onHttpError:
      onHttpError, onRenderProcessGone:
      onRenderProcessGone, onMessage:
      onMessage, onOpenWindow:
      onOpenWindow, hasOnOpenWindowEvent:
      onOpenWindowProp !== undefined, onShouldStartLoadWithRequest:
      onShouldStartLoadWithRequest, ref:
      webViewRef, source:


      sourceResolved, newSource:
      newSource, style:
      [styles.container, styles.webView, style], overScrollMode:
      overScrollMode, javaScriptEnabled:
      javaScriptEnabled, thirdPartyCookiesEnabled:
      thirdPartyCookiesEnabled, scalesPageToFit:
      scalesPageToFit, allowsFullscreenVideo:
      allowsFullscreenVideo, allowFileAccess:
      allowFileAccess, saveFormDataDisabled:
      saveFormDataDisabled, cacheEnabled:
      cacheEnabled, androidLayerType:
      androidLayerType, setSupportMultipleWindows:
      setSupportMultipleWindows, setBuiltInZoomControls:
      setBuiltInZoomControls, setDisplayZoomControls:
      setDisplayZoomControls, nestedScrollEnabled:
      nestedScrollEnabled, injectedJavaScriptObject:
      JSON.stringify(injectedJavaScriptObject), ...
      nativeConfig?.props });



    const otherView = renderOverlay({ viewState, lastErrorEvent, renderLoading, renderError });
    return createElement('view', { style: [styles.container, containerStyle] }, webView, otherView);

  }
);

const isFileUploadSupported = async () => true;

const WebView = Object.assign(WebViewComponent, { isFileUploadSupported });

export default WebView;
