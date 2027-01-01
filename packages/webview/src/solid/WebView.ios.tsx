import { NativeView } from '@symbiote-native/solid/port-runtime';
import { runEffect } from '@symbiote-native/solid/port-runtime';
import { createMemo, splitProps } from 'solid-js';
import type { Accessor } from 'solid-js';import { type ImageSourcePropType } from 'react-native';import { Image } from "@symbiote-native/solid";import { renderWebViewOverlay } from '../core/render-webview-overlay';
import { Commands } from './RNCWebViewNativeComponent';const RNCWebView = "RNCWebView";
import RNCWebViewModule from '../core/NativeRNCWebViewModule';
import {
  defaultOriginWhitelist,
  defaultRenderError,
  defaultRenderLoading,
  useWebViewLogic } from
'./WebViewShared';
import { type IOSWebViewProps, type DecelerationRateConstant, type WebViewSourceUri } from './WebViewTypes';
import styles from '../core/WebView.styles';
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
<T,>(value: Accessor<T>, name: string) {
  const ref = { current: value() };runEffect(() => {const _value = value();
    if (ref.current !== _value) {
      console.warn(`Changes to property ${name} do nothing after the initial render.`);
      ref.current = _value;
    }}, [() => value()]);
}const WebViewComponent = (props:
  IOSWebViewProps & {ref?: (handle: unknown) => void;}) =>
{const [, otherProps] = splitProps(props, ["fraudulentWebsiteWarningEnabled", "javaScriptEnabled", "cacheEnabled", "originWhitelist", "useSharedProcessPool", "textInteractionEnabled", "injectedJavaScript", "injectedJavaScriptBeforeContentLoaded", "injectedJavaScriptForMainFrameOnly", "injectedJavaScriptBeforeContentLoadedForMainFrameOnly", "injectedJavaScriptObject", "startInLoadingState", "onNavigationStateChange", "onLoadStart", "onError", "onLoad", "onLoadEnd", "onLoadProgress", "onContentProcessDidTerminate", "onFileDownload", "onHttpError", "onMessage", "onOpenWindow", "renderLoading", "renderError", "style", "containerStyle", "source", "nativeConfig", "allowsInlineMediaPlayback", "allowsPictureInPictureMediaPlayback", "allowsAirPlayForMediaPlayback", "mediaPlaybackRequiresUserAction", "dataDetectorTypes", "incognito", "decelerationRate", "onShouldStartLoadWithRequest", "removeIosKeyboardObserver", "ref"]);const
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
  });const
  webViewRef: {current: import("@symbiote-native/solid").IHostInstance | null;} = { current: null };const handle =
  {
    goForward: () => webViewRef.current && Commands.goForward(webViewRef.current),
    goBack: () => webViewRef.current && Commands.goBack(webViewRef.current),
    reload: () => {
      _useWebViewLogic().setViewState('LOADING');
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
  };props.ref?.(handle);
  useWarnIfChanges(createMemo(() => props.allowsInlineMediaPlayback), 'allowsInlineMediaPlayback');
  useWarnIfChanges(createMemo(() => props.allowsPictureInPictureMediaPlayback === undefined ? true : props.allowsPictureInPictureMediaPlayback), 'allowsPictureInPictureMediaPlayback');
  useWarnIfChanges(createMemo(() => props.allowsAirPlayForMediaPlayback), 'allowsAirPlayForMediaPlayback');
  useWarnIfChanges(createMemo(() => props.incognito), 'incognito');
  useWarnIfChanges(createMemo(() => props.mediaPlaybackRequiresUserAction), 'mediaPlaybackRequiresUserAction');
  useWarnIfChanges(createMemo(() => props.dataDetectorTypes), 'dataDetectorTypes');
  useWarnIfChanges(createMemo(() => props.removeIosKeyboardObserver), 'removeIosKeyboardObserver');const
  sourceResolved = createMemo(() => resolveAssetSource(props.source as ImageSourcePropType));const
  newSource = createMemo(() => {const _sourceResolved = sourceResolved();return (
      typeof _sourceResolved === 'object' ?
      Object.fromEntries(
        Object.entries(_sourceResolved as WebViewSourceUri).map(([key, value]) => [
          key,
          key === 'headers' && value && typeof value === 'object'
            ? Object.entries(value).map(([name, headerValue]) => ({ name, value: headerValue }))
            : value,
        ]),
      ) : _sourceResolved);});const
  decelerationRate = createMemo(() => processDecelerationRate(props.decelerationRate));const
  NativeWebView = createMemo(() => props.nativeConfig?.component || RNCWebView);const
  webViewStyles = createMemo(() => [styles.container, styles.webView, props.style]);const
  webView = createMemo(() =>
  <NativeView view={NativeWebView()}
  key="webViewKey"
  {...otherProps}
  newSource={newSource()}
  style={webViewStyles()}
  decelerationRate={decelerationRate()}
  fraudulentWebsiteWarningEnabled={props.fraudulentWebsiteWarningEnabled === undefined ? true : props.fraudulentWebsiteWarningEnabled}
  javaScriptEnabled={props.javaScriptEnabled === undefined ? true : props.javaScriptEnabled}
  cacheEnabled={props.cacheEnabled === undefined ? true : props.cacheEnabled}
  useSharedProcessPool={props.useSharedProcessPool === undefined ? true : props.useSharedProcessPool}
  textInteractionEnabled={props.textInteractionEnabled === undefined ? true : props.textInteractionEnabled}
  messagingEnabled={typeof props.onMessage === 'function'}
  messagingModuleName=""
  onLoadingError={_useWebViewLogic().onLoadingError}
  onLoadingFinish={_useWebViewLogic().onLoadingFinish}
  onLoadingProgress={_useWebViewLogic().onLoadingProgress}
  onFileDownload={props.onFileDownload}
  onLoadingStart={_useWebViewLogic().onLoadingStart}
  onHttpError={_useWebViewLogic().onHttpError}
  onMessage={_useWebViewLogic().onMessage}
  onOpenWindow={props.onOpenWindow && _useWebViewLogic().onOpenWindow}
  hasOnOpenWindowEvent={props.onOpenWindow !== undefined}
  onShouldStartLoadWithRequest={_useWebViewLogic().onShouldStartLoadWithRequest}
  onContentProcessDidTerminate={_useWebViewLogic().onContentProcessDidTerminate}
  injectedJavaScript={props.injectedJavaScript}
  injectedJavaScriptBeforeContentLoaded={props.injectedJavaScriptBeforeContentLoaded}
  injectedJavaScriptForMainFrameOnly={props.injectedJavaScriptForMainFrameOnly === undefined ? true : props.injectedJavaScriptForMainFrameOnly}
  injectedJavaScriptBeforeContentLoadedForMainFrameOnly={props.injectedJavaScriptBeforeContentLoadedForMainFrameOnly === undefined ? true : props.injectedJavaScriptBeforeContentLoadedForMainFrameOnly
  }
  injectedJavaScriptObject={JSON.stringify(props.injectedJavaScriptObject)}
  dataDetectorTypes={
  !props.dataDetectorTypes || Array.isArray(props.dataDetectorTypes) ? props.dataDetectorTypes :
  [props.dataDetectorTypes]
  }
  allowsAirPlayForMediaPlayback={props.allowsAirPlayForMediaPlayback}
  allowsInlineMediaPlayback={props.allowsInlineMediaPlayback}
  allowsPictureInPictureMediaPlayback={props.allowsPictureInPictureMediaPlayback === undefined ? true : props.allowsPictureInPictureMediaPlayback}
  incognito={props.incognito}
  mediaPlaybackRequiresUserAction={props.mediaPlaybackRequiresUserAction}
  removeIosKeyboardObserver={props.removeIosKeyboardObserver}
  hasOnFileDownload={!!props.onFileDownload}
  ref={(node: import("@symbiote-native/solid").IHostInstance) => {webViewRef.current = node;}}
  source={sourceResolved()}
  {...props.nativeConfig?.props} />);
const otherView = createMemo(() => {
    const logic = _useWebViewLogic();
    return renderWebViewOverlay(logic.viewState, logic.lastErrorEvent,
      props.renderLoading || defaultRenderLoading, props.renderError || defaultRenderError);
  });const
  webViewContainerStyle = createMemo(() => [styles.container, props.containerStyle]);  return (
    <view style={webViewContainerStyle()}>
        {webView()}
        {otherView()}
      </view>);
};
const isFileUploadSupported: () => Promise<boolean> = async () => true;
const WebView = Object.assign(WebViewComponent, { isFileUploadSupported });
export default WebView;