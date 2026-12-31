import { PortedElement } from './ported-element';
import { runEffect } from './effect';
import { shownValue } from './drawn-descriptor';
import {
  Component,
  Input,
  NO_ERRORS_SCHEMA,
  ViewChild,
  computed,
} from '@angular/core';
import type { Signal } from '@angular/core';
import {
  DescriptorOutlet,
  SYMBIOTE_ELEMENTS,
  SymbioteHostPropsDirective,
  hostInstance,
} from '@symbiote-native/angular';
import { NgTemplateOutlet } from '@angular/common';
import { type ImageSourcePropType } from 'react-native';
import { Image } from '@symbiote-native/angular';
import invariant from 'invariant';
import { Commands } from './RNCWebViewNativeComponent';
import RNCWebViewModule from '../core/NativeRNCWebViewModule';
import {
  defaultOriginWhitelist,
  defaultRenderError,
  defaultRenderLoading,
  injectWebViewLogic,
} from './WebViewShared';
import {
  type IOSWebViewProps,
  type DecelerationRateConstant,
  type WebViewSourceUri,
} from './WebViewTypes';

import styles from '../core/WebView.styles';

const resolveAssetSource = (source: ImageSourcePropType) =>
  Image.resolveAssetSource(source);
const processDecelerationRate = (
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
function injectWarnIfChanges<T extends unknown>(
  value: Signal<T>,
  name: string,
) {
  const ref = { current: value() };
  runEffect(() => {
    const _value = value();
    if (ref.current !== _value) {
      console.warn(
        `Changes to property ${name} do nothing after the initial render.`,
      );
      ref.current = _value;
    }
  }, [() => value()]);
}
function setupWebViewComponent(_inputs: Signal<Partial<IOSWebViewProps>>) {
  const _bound = computed(() => {
    const {
      fraudulentWebsiteWarningEnabled = true,
      javaScriptEnabled = true,
      cacheEnabled = true,
      originWhitelist = defaultOriginWhitelist,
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
      ...otherProps
    } = _inputs();
    return {
      fraudulentWebsiteWarningEnabled,
      javaScriptEnabled,
      cacheEnabled,
      originWhitelist,
      useSharedProcessPool,
      textInteractionEnabled,
      injectedJavaScript,
      injectedJavaScriptBeforeContentLoaded,
      injectedJavaScriptForMainFrameOnly,
      injectedJavaScriptBeforeContentLoadedForMainFrameOnly,
      injectedJavaScriptObject,
      startInLoadingState,
      onNavigationStateChange,
      onLoadStart,
      onError,
      onLoad,
      onLoadEnd,
      onLoadProgress,
      onContentProcessDidTerminateProp,
      onFileDownload,
      onHttpErrorProp,
      onMessageProp,
      onOpenWindowProp,
      renderLoading,
      renderError,
      style,
      containerStyle,
      source,
      nativeConfig,
      allowsInlineMediaPlayback,
      allowsPictureInPictureMediaPlayback,
      allowsAirPlayForMediaPlayback,
      mediaPlaybackRequiresUserAction,
      dataDetectorTypes,
      incognito,
      decelerationRateProp,
      onShouldStartLoadWithRequestProp,
      removeIosKeyboardObserver,
      otherProps,
    };
  });
  const fraudulentWebsiteWarningEnabled = computed(
    () => _bound().fraudulentWebsiteWarningEnabled,
  );
  const javaScriptEnabled = computed(() => _bound().javaScriptEnabled);
  const cacheEnabled = computed(() => _bound().cacheEnabled);
  const originWhitelist = computed(() => _bound().originWhitelist);
  const useSharedProcessPool = computed(() => _bound().useSharedProcessPool);
  const textInteractionEnabled = computed(
    () => _bound().textInteractionEnabled,
  );
  const injectedJavaScript = computed(() => _bound().injectedJavaScript);
  const injectedJavaScriptBeforeContentLoaded = computed(
    () => _bound().injectedJavaScriptBeforeContentLoaded,
  );
  const injectedJavaScriptForMainFrameOnly = computed(
    () => _bound().injectedJavaScriptForMainFrameOnly,
  );
  const injectedJavaScriptBeforeContentLoadedForMainFrameOnly = computed(
    () => _bound().injectedJavaScriptBeforeContentLoadedForMainFrameOnly,
  );
  const injectedJavaScriptObject = computed(
    () => _bound().injectedJavaScriptObject,
  );
  const startInLoadingState = computed(() => _bound().startInLoadingState);
  const onNavigationStateChange = computed(
    () => _bound().onNavigationStateChange,
  );
  const onLoadStart = computed(() => _bound().onLoadStart);
  const onError = computed(() => _bound().onError);
  const onLoad = computed(() => _bound().onLoad);
  const onLoadEnd = computed(() => _bound().onLoadEnd);
  const onLoadProgress = computed(() => _bound().onLoadProgress);
  const onContentProcessDidTerminateProp = computed(
    () => _bound().onContentProcessDidTerminateProp,
  );
  const onFileDownload = computed(() => _bound().onFileDownload);
  const onHttpErrorProp = computed(() => _bound().onHttpErrorProp);
  const onMessageProp = computed(() => _bound().onMessageProp);
  const onOpenWindowProp = computed(() => _bound().onOpenWindowProp);
  const renderLoading = computed(() => _bound().renderLoading);
  const renderError = computed(() => _bound().renderError);
  const style = computed(() => _bound().style);
  const containerStyle = computed(() => _bound().containerStyle);
  const source = computed(() => _bound().source);
  const nativeConfig = computed(() => _bound().nativeConfig);
  const allowsInlineMediaPlayback = computed(
    () => _bound().allowsInlineMediaPlayback,
  );
  const allowsPictureInPictureMediaPlayback = computed(
    () => _bound().allowsPictureInPictureMediaPlayback,
  );
  const allowsAirPlayForMediaPlayback = computed(
    () => _bound().allowsAirPlayForMediaPlayback,
  );
  const mediaPlaybackRequiresUserAction = computed(
    () => _bound().mediaPlaybackRequiresUserAction,
  );
  const dataDetectorTypes = computed(() => _bound().dataDetectorTypes);
  const incognito = computed(() => _bound().incognito);
  const decelerationRateProp = computed(() => _bound().decelerationRateProp);
  const onShouldStartLoadWithRequestProp = computed(
    () => _bound().onShouldStartLoadWithRequestProp,
  );
  const removeIosKeyboardObserver = computed(
    () => _bound().removeIosKeyboardObserver,
  );
  const otherProps = computed(() => _bound().otherProps);
  const webViewRef: {
    current: import('@symbiote-native/angular').IHostInstance | null;
  } = { current: null };
  const onShouldStartLoadWithRequestCallback = (
    shouldStart: boolean,
    _url: string,
    lockIdentifier = 0,
  ) => {
    RNCWebViewModule.shouldStartLoadWithLockIdentifier(
      shouldStart,
      lockIdentifier,
    );
  };
  const _useWebViewLogic = injectWebViewLogic({
    onNavigationStateChange: onNavigationStateChange(),
    onLoad: onLoad(),
    onError: onError(),
    onHttpErrorProp: onHttpErrorProp(),
    onLoadEnd: onLoadEnd(),
    onLoadProgress: onLoadProgress(),
    onLoadStart: onLoadStart(),
    onMessageProp: onMessageProp(),
    onOpenWindowProp: onOpenWindowProp(),
    startInLoadingState: startInLoadingState(),
    originWhitelist: originWhitelist(),
    onShouldStartLoadWithRequestProp: onShouldStartLoadWithRequestProp(),
    onShouldStartLoadWithRequestCallback,
    onContentProcessDidTerminateProp: onContentProcessDidTerminateProp(),
  });
  const handle = {
    goForward: () =>
      webViewRef.current && Commands.goForward(webViewRef.current),
    goBack: () => webViewRef.current && Commands.goBack(webViewRef.current),
    reload: () => {
      _useWebViewLogic().setViewState('LOADING');
      if (webViewRef.current) {
        Commands.reload(webViewRef.current);
      }
    },
    stopLoading: () =>
      webViewRef.current && Commands.stopLoading(webViewRef.current),
    postMessage: (data: string) =>
      webViewRef.current && Commands.postMessage(webViewRef.current, data),
    injectJavaScript: (data: string) =>
      webViewRef.current && Commands.injectJavaScript(webViewRef.current, data),
    requestFocus: () =>
      webViewRef.current && Commands.requestFocus(webViewRef.current),
    clearCache: (includeDiskFiles: boolean) =>
      webViewRef.current &&
      Commands.clearCache(webViewRef.current, includeDiskFiles),
  };

  injectWarnIfChanges(
    computed(() =>
      computed(
        () =>
          computed(() => {
            const {
              fraudulentWebsiteWarningEnabled = true,
              javaScriptEnabled = true,
              cacheEnabled = true,
              originWhitelist = defaultOriginWhitelist,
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
              ...otherProps
            } = _inputs();
            return {
              fraudulentWebsiteWarningEnabled,
              javaScriptEnabled,
              cacheEnabled,
              originWhitelist,
              useSharedProcessPool,
              textInteractionEnabled,
              injectedJavaScript,
              injectedJavaScriptBeforeContentLoaded,
              injectedJavaScriptForMainFrameOnly,
              injectedJavaScriptBeforeContentLoadedForMainFrameOnly,
              injectedJavaScriptObject,
              startInLoadingState,
              onNavigationStateChange,
              onLoadStart,
              onError,
              onLoad,
              onLoadEnd,
              onLoadProgress,
              onContentProcessDidTerminateProp,
              onFileDownload,
              onHttpErrorProp,
              onMessageProp,
              onOpenWindowProp,
              renderLoading,
              renderError,
              style,
              containerStyle,
              source,
              nativeConfig,
              allowsInlineMediaPlayback,
              allowsPictureInPictureMediaPlayback,
              allowsAirPlayForMediaPlayback,
              mediaPlaybackRequiresUserAction,
              dataDetectorTypes,
              incognito,
              decelerationRateProp,
              onShouldStartLoadWithRequestProp,
              removeIosKeyboardObserver,
              otherProps,
            };
          })().allowsInlineMediaPlayback,
      )(),
    ),
    'allowsInlineMediaPlayback',
  );
  injectWarnIfChanges(
    computed(() =>
      computed(
        () =>
          computed(() => {
            const {
              fraudulentWebsiteWarningEnabled = true,
              javaScriptEnabled = true,
              cacheEnabled = true,
              originWhitelist = defaultOriginWhitelist,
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
              ...otherProps
            } = _inputs();
            return {
              fraudulentWebsiteWarningEnabled,
              javaScriptEnabled,
              cacheEnabled,
              originWhitelist,
              useSharedProcessPool,
              textInteractionEnabled,
              injectedJavaScript,
              injectedJavaScriptBeforeContentLoaded,
              injectedJavaScriptForMainFrameOnly,
              injectedJavaScriptBeforeContentLoadedForMainFrameOnly,
              injectedJavaScriptObject,
              startInLoadingState,
              onNavigationStateChange,
              onLoadStart,
              onError,
              onLoad,
              onLoadEnd,
              onLoadProgress,
              onContentProcessDidTerminateProp,
              onFileDownload,
              onHttpErrorProp,
              onMessageProp,
              onOpenWindowProp,
              renderLoading,
              renderError,
              style,
              containerStyle,
              source,
              nativeConfig,
              allowsInlineMediaPlayback,
              allowsPictureInPictureMediaPlayback,
              allowsAirPlayForMediaPlayback,
              mediaPlaybackRequiresUserAction,
              dataDetectorTypes,
              incognito,
              decelerationRateProp,
              onShouldStartLoadWithRequestProp,
              removeIosKeyboardObserver,
              otherProps,
            };
          })().allowsPictureInPictureMediaPlayback,
      )(),
    ),
    'allowsPictureInPictureMediaPlayback',
  );
  injectWarnIfChanges(
    computed(() =>
      computed(
        () =>
          computed(() => {
            const {
              fraudulentWebsiteWarningEnabled = true,
              javaScriptEnabled = true,
              cacheEnabled = true,
              originWhitelist = defaultOriginWhitelist,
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
              ...otherProps
            } = _inputs();
            return {
              fraudulentWebsiteWarningEnabled,
              javaScriptEnabled,
              cacheEnabled,
              originWhitelist,
              useSharedProcessPool,
              textInteractionEnabled,
              injectedJavaScript,
              injectedJavaScriptBeforeContentLoaded,
              injectedJavaScriptForMainFrameOnly,
              injectedJavaScriptBeforeContentLoadedForMainFrameOnly,
              injectedJavaScriptObject,
              startInLoadingState,
              onNavigationStateChange,
              onLoadStart,
              onError,
              onLoad,
              onLoadEnd,
              onLoadProgress,
              onContentProcessDidTerminateProp,
              onFileDownload,
              onHttpErrorProp,
              onMessageProp,
              onOpenWindowProp,
              renderLoading,
              renderError,
              style,
              containerStyle,
              source,
              nativeConfig,
              allowsInlineMediaPlayback,
              allowsPictureInPictureMediaPlayback,
              allowsAirPlayForMediaPlayback,
              mediaPlaybackRequiresUserAction,
              dataDetectorTypes,
              incognito,
              decelerationRateProp,
              onShouldStartLoadWithRequestProp,
              removeIosKeyboardObserver,
              otherProps,
            };
          })().allowsAirPlayForMediaPlayback,
      )(),
    ),
    'allowsAirPlayForMediaPlayback',
  );
  injectWarnIfChanges(
    computed(() =>
      computed(
        () =>
          computed(() => {
            const {
              fraudulentWebsiteWarningEnabled = true,
              javaScriptEnabled = true,
              cacheEnabled = true,
              originWhitelist = defaultOriginWhitelist,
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
              ...otherProps
            } = _inputs();
            return {
              fraudulentWebsiteWarningEnabled,
              javaScriptEnabled,
              cacheEnabled,
              originWhitelist,
              useSharedProcessPool,
              textInteractionEnabled,
              injectedJavaScript,
              injectedJavaScriptBeforeContentLoaded,
              injectedJavaScriptForMainFrameOnly,
              injectedJavaScriptBeforeContentLoadedForMainFrameOnly,
              injectedJavaScriptObject,
              startInLoadingState,
              onNavigationStateChange,
              onLoadStart,
              onError,
              onLoad,
              onLoadEnd,
              onLoadProgress,
              onContentProcessDidTerminateProp,
              onFileDownload,
              onHttpErrorProp,
              onMessageProp,
              onOpenWindowProp,
              renderLoading,
              renderError,
              style,
              containerStyle,
              source,
              nativeConfig,
              allowsInlineMediaPlayback,
              allowsPictureInPictureMediaPlayback,
              allowsAirPlayForMediaPlayback,
              mediaPlaybackRequiresUserAction,
              dataDetectorTypes,
              incognito,
              decelerationRateProp,
              onShouldStartLoadWithRequestProp,
              removeIosKeyboardObserver,
              otherProps,
            };
          })().incognito,
      )(),
    ),
    'incognito',
  );
  injectWarnIfChanges(
    computed(() =>
      computed(
        () =>
          computed(() => {
            const {
              fraudulentWebsiteWarningEnabled = true,
              javaScriptEnabled = true,
              cacheEnabled = true,
              originWhitelist = defaultOriginWhitelist,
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
              ...otherProps
            } = _inputs();
            return {
              fraudulentWebsiteWarningEnabled,
              javaScriptEnabled,
              cacheEnabled,
              originWhitelist,
              useSharedProcessPool,
              textInteractionEnabled,
              injectedJavaScript,
              injectedJavaScriptBeforeContentLoaded,
              injectedJavaScriptForMainFrameOnly,
              injectedJavaScriptBeforeContentLoadedForMainFrameOnly,
              injectedJavaScriptObject,
              startInLoadingState,
              onNavigationStateChange,
              onLoadStart,
              onError,
              onLoad,
              onLoadEnd,
              onLoadProgress,
              onContentProcessDidTerminateProp,
              onFileDownload,
              onHttpErrorProp,
              onMessageProp,
              onOpenWindowProp,
              renderLoading,
              renderError,
              style,
              containerStyle,
              source,
              nativeConfig,
              allowsInlineMediaPlayback,
              allowsPictureInPictureMediaPlayback,
              allowsAirPlayForMediaPlayback,
              mediaPlaybackRequiresUserAction,
              dataDetectorTypes,
              incognito,
              decelerationRateProp,
              onShouldStartLoadWithRequestProp,
              removeIosKeyboardObserver,
              otherProps,
            };
          })().mediaPlaybackRequiresUserAction,
      )(),
    ),
    'mediaPlaybackRequiresUserAction',
  );
  injectWarnIfChanges(
    computed(() =>
      computed(
        () =>
          computed(() => {
            const {
              fraudulentWebsiteWarningEnabled = true,
              javaScriptEnabled = true,
              cacheEnabled = true,
              originWhitelist = defaultOriginWhitelist,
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
              ...otherProps
            } = _inputs();
            return {
              fraudulentWebsiteWarningEnabled,
              javaScriptEnabled,
              cacheEnabled,
              originWhitelist,
              useSharedProcessPool,
              textInteractionEnabled,
              injectedJavaScript,
              injectedJavaScriptBeforeContentLoaded,
              injectedJavaScriptForMainFrameOnly,
              injectedJavaScriptBeforeContentLoadedForMainFrameOnly,
              injectedJavaScriptObject,
              startInLoadingState,
              onNavigationStateChange,
              onLoadStart,
              onError,
              onLoad,
              onLoadEnd,
              onLoadProgress,
              onContentProcessDidTerminateProp,
              onFileDownload,
              onHttpErrorProp,
              onMessageProp,
              onOpenWindowProp,
              renderLoading,
              renderError,
              style,
              containerStyle,
              source,
              nativeConfig,
              allowsInlineMediaPlayback,
              allowsPictureInPictureMediaPlayback,
              allowsAirPlayForMediaPlayback,
              mediaPlaybackRequiresUserAction,
              dataDetectorTypes,
              incognito,
              decelerationRateProp,
              onShouldStartLoadWithRequestProp,
              removeIosKeyboardObserver,
              otherProps,
            };
          })().dataDetectorTypes,
      )(),
    ),
    'dataDetectorTypes',
  );
  injectWarnIfChanges(
    computed(() =>
      computed(
        () =>
          computed(() => {
            const {
              fraudulentWebsiteWarningEnabled = true,
              javaScriptEnabled = true,
              cacheEnabled = true,
              originWhitelist = defaultOriginWhitelist,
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
              ...otherProps
            } = _inputs();
            return {
              fraudulentWebsiteWarningEnabled,
              javaScriptEnabled,
              cacheEnabled,
              originWhitelist,
              useSharedProcessPool,
              textInteractionEnabled,
              injectedJavaScript,
              injectedJavaScriptBeforeContentLoaded,
              injectedJavaScriptForMainFrameOnly,
              injectedJavaScriptBeforeContentLoadedForMainFrameOnly,
              injectedJavaScriptObject,
              startInLoadingState,
              onNavigationStateChange,
              onLoadStart,
              onError,
              onLoad,
              onLoadEnd,
              onLoadProgress,
              onContentProcessDidTerminateProp,
              onFileDownload,
              onHttpErrorProp,
              onMessageProp,
              onOpenWindowProp,
              renderLoading,
              renderError,
              style,
              containerStyle,
              source,
              nativeConfig,
              allowsInlineMediaPlayback,
              allowsPictureInPictureMediaPlayback,
              allowsAirPlayForMediaPlayback,
              mediaPlaybackRequiresUserAction,
              dataDetectorTypes,
              incognito,
              decelerationRateProp,
              onShouldStartLoadWithRequestProp,
              removeIosKeyboardObserver,
              otherProps,
            };
          })().removeIosKeyboardObserver,
      )(),
    ),
    'removeIosKeyboardObserver',
  );
  const otherView = computed(() => {
    const _useWebViewLogic2 = _useWebViewLogic();
    const _lastErrorEvent = _useWebViewLogic2.lastErrorEvent;
    const _viewState = _useWebViewLogic2.viewState;

    let otherView = null;
    if (_viewState === 'LOADING') {
      otherView = (renderLoading() || defaultRenderLoading)();
    } else if (_viewState === 'ERROR') {
      invariant(
        _lastErrorEvent != null,
        'lastErrorEvent expected to be non-null',
      );
      otherView = (renderError() || defaultRenderError)(
        _lastErrorEvent?.domain,
        _lastErrorEvent?.code ?? 0,
        _lastErrorEvent?.description ?? '',
      );
    }
    return otherView;
  });
  const webViewStyles = computed(() => [
    styles.container,
    styles.webView,
    style(),
  ]);
  const webViewContainerStyle = computed(() => [
    styles.container,
    containerStyle(),
  ]);
  const decelerationRate = computed(() =>
    processDecelerationRate(decelerationRateProp()),
  );
  const NativeWebView = computed(
    () => nativeConfig()?.component || 'RNCWebView',
  );
  const sourceResolved = computed(() =>
    resolveAssetSource(source() as ImageSourcePropType),
  );
  const newSource = computed(() => {
    const _sourceResolved = sourceResolved();
    return typeof _sourceResolved === 'object'
      ? Object.entries(_sourceResolved as WebViewSourceUri).reduce(
          (prev, [currKey, currValue]) => {
            return {
              ...prev,
              [currKey]:
                currKey === 'headers' &&
                currValue &&
                typeof currValue === 'object'
                  ? Object.entries(currValue).map(([key, value]) => {
                      return {
                        name: key,
                        value,
                      };
                    })
                  : currValue,
            };
          },
          {},
        )
      : _sourceResolved;
  });
  return {
    nativeProps: computed(() => ({ style: webViewContainerStyle() })),
    drawn0Props: computed(() => {
      const _dataDetectorTypes = dataDetectorTypes();
      const _onOpenWindowProp = onOpenWindowProp();
      const _onFileDownload = onFileDownload();
      const _useWebViewLogic3 = _useWebViewLogic();
      return {
        type: NativeWebView(),
        props: {
          key: 'webViewKey',
          ...otherProps(),
          fraudulentWebsiteWarningEnabled: fraudulentWebsiteWarningEnabled(),
          javaScriptEnabled: javaScriptEnabled(),
          cacheEnabled: cacheEnabled(),
          useSharedProcessPool: useSharedProcessPool(),
          textInteractionEnabled: textInteractionEnabled(),
          decelerationRate: decelerationRate(),
          messagingEnabled: typeof onMessageProp() === 'function',
          messagingModuleName: '',
          onLoadingError: _useWebViewLogic3.onLoadingError,
          onLoadingFinish: _useWebViewLogic3.onLoadingFinish,
          onLoadingProgress: _useWebViewLogic3.onLoadingProgress,
          onFileDownload: _onFileDownload,
          onLoadingStart: _useWebViewLogic3.onLoadingStart,
          onHttpError: _useWebViewLogic3.onHttpError,
          onMessage: _useWebViewLogic3.onMessage,
          onOpenWindow: _onOpenWindowProp && _useWebViewLogic3.onOpenWindow,
          hasOnOpenWindowEvent: _onOpenWindowProp !== undefined,
          onShouldStartLoadWithRequest:
            _useWebViewLogic3.onShouldStartLoadWithRequest,
          onContentProcessDidTerminate:
            _useWebViewLogic3.onContentProcessDidTerminate,
          injectedJavaScript: injectedJavaScript(),
          injectedJavaScriptBeforeContentLoaded:
            injectedJavaScriptBeforeContentLoaded(),
          injectedJavaScriptForMainFrameOnly:
            injectedJavaScriptForMainFrameOnly(),
          injectedJavaScriptBeforeContentLoadedForMainFrameOnly:
            injectedJavaScriptBeforeContentLoadedForMainFrameOnly(),
          injectedJavaScriptObject: JSON.stringify(injectedJavaScriptObject()),
          dataDetectorTypes:
            !_dataDetectorTypes || Array.isArray(_dataDetectorTypes)
              ? _dataDetectorTypes
              : [_dataDetectorTypes],
          allowsAirPlayForMediaPlayback: allowsAirPlayForMediaPlayback(),
          allowsInlineMediaPlayback: allowsInlineMediaPlayback(),
          allowsPictureInPictureMediaPlayback:
            allowsPictureInPictureMediaPlayback(),
          incognito: incognito(),
          mediaPlaybackRequiresUserAction: mediaPlaybackRequiresUserAction(),
          removeIosKeyboardObserver: removeIosKeyboardObserver(),
          newSource: newSource(),
          style: webViewStyles(),
          hasOnFileDownload: !!_onFileDownload,
          source: sourceResolved(),
          ...nativeConfig()?.props,
        },
        children: [],
      };
    }),
    drawn0Ref: computed(() => webViewRef),
    drawn1Value: computed(() => shownValue(otherView())),
    handle: handle,
  };
}
export
@Component({
  selector: 'WebViewComponent',
  standalone: true,
  imports: [
    SymbioteHostPropsDirective,
    DescriptorOutlet,
    NgTemplateOutlet,
    SYMBIOTE_ELEMENTS,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '<view [symbioteHostProps]="scope.nativeProps()"><symbiote-descriptor-outlet #drawn0 [node]="scope.drawn0Props()"></symbiote-descriptor-outlet>@for (shown of scope.drawn1Value(); track shown.key) { @if (shown.node) { <symbiote-descriptor-outlet [node]="shown.node" /> } @else if (shown.template) { <ng-container [ngTemplateOutlet]="shown.template" /> } @else { {{ shown.text }} } }</view>',
})
class WebViewComponent extends PortedElement<
  IOSWebViewProps,
  ReturnType<typeof setupWebViewComponent>
> {
  @Input() source?: IOSWebViewProps['source'] = undefined;
  @Input() javaScriptEnabled?: IOSWebViewProps['javaScriptEnabled'] = undefined;
  @Input()
  javaScriptCanOpenWindowsAutomatically?: IOSWebViewProps['javaScriptCanOpenWindowsAutomatically'] =
    undefined;
  @Input() containerStyle?: IOSWebViewProps['containerStyle'] = undefined;
  @Input() renderError?: IOSWebViewProps['renderError'] = undefined;
  @Input() renderLoading?: IOSWebViewProps['renderLoading'] = undefined;
  @Input() onScroll?: IOSWebViewProps['onScroll'] = undefined;
  @Input() onLoad?: IOSWebViewProps['onLoad'] = undefined;
  @Input() onLoadEnd?: IOSWebViewProps['onLoadEnd'] = undefined;
  @Input() onLoadStart?: IOSWebViewProps['onLoadStart'] = undefined;
  @Input() onError?: IOSWebViewProps['onError'] = undefined;
  @Input() onHttpError?: IOSWebViewProps['onHttpError'] = undefined;
  @Input()
  onNavigationStateChange?: IOSWebViewProps['onNavigationStateChange'] =
    undefined;
  @Input() onMessage?: IOSWebViewProps['onMessage'] = undefined;
  @Input() onLoadProgress?: IOSWebViewProps['onLoadProgress'] = undefined;
  @Input() startInLoadingState?: IOSWebViewProps['startInLoadingState'] =
    undefined;
  @Input() injectedJavaScript?: IOSWebViewProps['injectedJavaScript'] =
    undefined;
  @Input()
  injectedJavaScriptBeforeContentLoaded?: IOSWebViewProps['injectedJavaScriptBeforeContentLoaded'] =
    undefined;
  @Input()
  injectedJavaScriptForMainFrameOnly?: IOSWebViewProps['injectedJavaScriptForMainFrameOnly'] =
    undefined;
  @Input()
  injectedJavaScriptBeforeContentLoadedForMainFrameOnly?: IOSWebViewProps['injectedJavaScriptBeforeContentLoadedForMainFrameOnly'] =
    undefined;
  @Input()
  showsHorizontalScrollIndicator?: IOSWebViewProps['showsHorizontalScrollIndicator'] =
    undefined;
  @Input()
  showsVerticalScrollIndicator?: IOSWebViewProps['showsVerticalScrollIndicator'] =
    undefined;
  @Input()
  mediaPlaybackRequiresUserAction?: IOSWebViewProps['mediaPlaybackRequiresUserAction'] =
    undefined;
  @Input() originWhitelist?: IOSWebViewProps['originWhitelist'] = undefined;
  @Input()
  onShouldStartLoadWithRequest?: IOSWebViewProps['onShouldStartLoadWithRequest'] =
    undefined;
  @Input() nativeConfig?: IOSWebViewProps['nativeConfig'] = undefined;
  @Input() cacheEnabled?: IOSWebViewProps['cacheEnabled'] = undefined;
  @Input()
  applicationNameForUserAgent?: IOSWebViewProps['applicationNameForUserAgent'] =
    undefined;
  @Input() basicAuthCredential?: IOSWebViewProps['basicAuthCredential'] =
    undefined;
  @Input()
  injectedJavaScriptObject?: IOSWebViewProps['injectedJavaScriptObject'] =
    undefined;
  @Input()
  webviewDebuggingEnabled?: IOSWebViewProps['webviewDebuggingEnabled'] =
    undefined;
  @Input() paymentRequestEnabled?: IOSWebViewProps['paymentRequestEnabled'] =
    undefined;
  @Input() incognito?: IOSWebViewProps['incognito'] = undefined;
  @Input() bounces?: IOSWebViewProps['bounces'] = undefined;
  @Input() decelerationRate?: IOSWebViewProps['decelerationRate'] = undefined;
  @Input() scrollEnabled?: IOSWebViewProps['scrollEnabled'] = undefined;
  @Input() pagingEnabled?: IOSWebViewProps['pagingEnabled'] = undefined;
  @Input()
  automaticallyAdjustContentInsets?: IOSWebViewProps['automaticallyAdjustContentInsets'] =
    undefined;
  @Input()
  automaticallyAdjustsScrollIndicatorInsets?: IOSWebViewProps['automaticallyAdjustsScrollIndicatorInsets'] =
    undefined;
  @Input()
  contentInsetAdjustmentBehavior?: IOSWebViewProps['contentInsetAdjustmentBehavior'] =
    undefined;
  @Input() contentInset?: IOSWebViewProps['contentInset'] = undefined;
  @Input() contentMode?: IOSWebViewProps['contentMode'] = undefined;
  @Input() dataDetectorTypes?: IOSWebViewProps['dataDetectorTypes'] = undefined;
  @Input()
  allowsInlineMediaPlayback?: IOSWebViewProps['allowsInlineMediaPlayback'] =
    undefined;
  @Input()
  allowsPictureInPictureMediaPlayback?: IOSWebViewProps['allowsPictureInPictureMediaPlayback'] =
    undefined;
  @Input()
  allowsAirPlayForMediaPlayback?: IOSWebViewProps['allowsAirPlayForMediaPlayback'] =
    undefined;
  @Input()
  hideKeyboardAccessoryView?: IOSWebViewProps['hideKeyboardAccessoryView'] =
    undefined;
  @Input()
  removeIosKeyboardObserver?: IOSWebViewProps['removeIosKeyboardObserver'] =
    undefined;
  @Input()
  allowsBackForwardNavigationGestures?: IOSWebViewProps['allowsBackForwardNavigationGestures'] =
    undefined;
  @Input() useSharedProcessPool?: IOSWebViewProps['useSharedProcessPool'] =
    undefined;
  @Input() userAgent?: IOSWebViewProps['userAgent'] = undefined;
  @Input() allowsLinkPreview?: IOSWebViewProps['allowsLinkPreview'] = undefined;
  @Input() sharedCookiesEnabled?: IOSWebViewProps['sharedCookiesEnabled'] =
    undefined;
  @Input()
  ignoreSilentHardwareSwitch?: IOSWebViewProps['ignoreSilentHardwareSwitch'] =
    undefined;
  @Input()
  autoManageStatusBarEnabled?: IOSWebViewProps['autoManageStatusBarEnabled'] =
    undefined;
  @Input() directionalLockEnabled?: IOSWebViewProps['directionalLockEnabled'] =
    undefined;
  @Input()
  keyboardDisplayRequiresUserAction?: IOSWebViewProps['keyboardDisplayRequiresUserAction'] =
    undefined;
  @Input()
  allowingReadAccessToURL?: IOSWebViewProps['allowingReadAccessToURL'] =
    undefined;
  @Input()
  allowFileAccessFromFileURLs?: IOSWebViewProps['allowFileAccessFromFileURLs'] =
    undefined;
  @Input()
  allowUniversalAccessFromFileURLs?: IOSWebViewProps['allowUniversalAccessFromFileURLs'] =
    undefined;
  @Input()
  onContentProcessDidTerminate?: IOSWebViewProps['onContentProcessDidTerminate'] =
    undefined;
  @Input() onOpenWindow?: IOSWebViewProps['onOpenWindow'] = undefined;
  @Input() pullToRefreshEnabled?: IOSWebViewProps['pullToRefreshEnabled'] =
    undefined;
  @Input()
  refreshControlLightMode?: IOSWebViewProps['refreshControlLightMode'] =
    undefined;
  @Input() indicatorStyle?: IOSWebViewProps['indicatorStyle'] = undefined;
  @Input() onFileDownload?: IOSWebViewProps['onFileDownload'] = undefined;
  @Input()
  limitsNavigationsToAppBoundDomains?: IOSWebViewProps['limitsNavigationsToAppBoundDomains'] =
    undefined;
  @Input() textInteractionEnabled?: IOSWebViewProps['textInteractionEnabled'] =
    undefined;
  @Input()
  mediaCapturePermissionGrantType?: IOSWebViewProps['mediaCapturePermissionGrantType'] =
    undefined;
  @Input() enableApplePay?: IOSWebViewProps['enableApplePay'] = undefined;
  @Input() menuItems?: IOSWebViewProps['menuItems'] = undefined;
  @Input() suppressMenuItems?: IOSWebViewProps['suppressMenuItems'] = undefined;
  @Input() onCustomMenuSelection?: IOSWebViewProps['onCustomMenuSelection'] =
    undefined;
  @Input()
  fraudulentWebsiteWarningEnabled?: IOSWebViewProps['fraudulentWebsiteWarningEnabled'] =
    undefined;
  private readonly drawn0Attach = this.hostRef(node =>
    this.handOver(this.scope.drawn0Ref(), node),
  );
  @ViewChild('drawn0') drawn0Outlet?: DescriptorOutlet;
  drawn0Sync(): void {
    this.drawn0Attach(hostInstance(this.drawn0Outlet?.rootNode) ?? null);
  }
  ngAfterViewChecked(): void {
    this.drawn0Sync();
  }
  goForward(
    ...args: Parameters<
      ReturnType<typeof setupWebViewComponent>['handle']['goForward']
    >
  ): ReturnType<
    ReturnType<typeof setupWebViewComponent>['handle']['goForward']
  > {
    return this.scope.handle.goForward(...args);
  }
  goBack(
    ...args: Parameters<
      ReturnType<typeof setupWebViewComponent>['handle']['goBack']
    >
  ): ReturnType<ReturnType<typeof setupWebViewComponent>['handle']['goBack']> {
    return this.scope.handle.goBack(...args);
  }
  reload(
    ...args: Parameters<
      ReturnType<typeof setupWebViewComponent>['handle']['reload']
    >
  ): ReturnType<ReturnType<typeof setupWebViewComponent>['handle']['reload']> {
    return this.scope.handle.reload(...args);
  }
  stopLoading(
    ...args: Parameters<
      ReturnType<typeof setupWebViewComponent>['handle']['stopLoading']
    >
  ): ReturnType<
    ReturnType<typeof setupWebViewComponent>['handle']['stopLoading']
  > {
    return this.scope.handle.stopLoading(...args);
  }
  postMessage(
    ...args: Parameters<
      ReturnType<typeof setupWebViewComponent>['handle']['postMessage']
    >
  ): ReturnType<
    ReturnType<typeof setupWebViewComponent>['handle']['postMessage']
  > {
    return this.scope.handle.postMessage(...args);
  }
  injectJavaScript(
    ...args: Parameters<
      ReturnType<typeof setupWebViewComponent>['handle']['injectJavaScript']
    >
  ): ReturnType<
    ReturnType<typeof setupWebViewComponent>['handle']['injectJavaScript']
  > {
    return this.scope.handle.injectJavaScript(...args);
  }
  requestFocus(
    ...args: Parameters<
      ReturnType<typeof setupWebViewComponent>['handle']['requestFocus']
    >
  ): ReturnType<
    ReturnType<typeof setupWebViewComponent>['handle']['requestFocus']
  > {
    return this.scope.handle.requestFocus(...args);
  }
  clearCache(
    ...args: Parameters<
      ReturnType<typeof setupWebViewComponent>['handle']['clearCache']
    >
  ): ReturnType<
    ReturnType<typeof setupWebViewComponent>['handle']['clearCache']
  > {
    return this.scope.handle.clearCache(...args);
  }
  protected readonly setup = setupWebViewComponent;
}

const isFileUploadSupported: () => Promise<boolean> = async () => true;

const WebView = Object.assign(WebViewComponent, { isFileUploadSupported });

export default WebView;
