import { registerCallableModule as reactNativeRegisterCallableModule } from 'react-native';
import { PortedElement } from '@symbiote-native/angular/port-runtime';
import { runEffect } from '@symbiote-native/angular/port-runtime';
import { shownValue } from '@symbiote-native/angular/port-runtime';
import {
  Component,
  Input,
  NO_ERRORS_SCHEMA,
  TemplateRef,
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

import BatchedBridge from 'react-native/Libraries/BatchedBridge/BatchedBridge';
import EventEmitter from 'react-native/Libraries/vendor/emitter/EventEmitter';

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
  type AndroidWebViewProps,
  type WebViewSourceUri,
  type WebViewMessageEvent,
  type ShouldStartLoadRequestEvent,
} from './WebViewTypes';

import styles from '../core/WebView.styles';

const resolveAssetSource = (source: ImageSourcePropType) =>
  Image.resolveAssetSource(source);

const directEventEmitter = new EventEmitter();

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

let uniqueRef = 0;
function setupWebViewComponent(_inputs: Signal<Partial<AndroidWebViewProps>>) {
  const _bound = computed(() => {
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
    } = _inputs();
    return {
      overScrollMode,
      javaScriptEnabled,
      thirdPartyCookiesEnabled,
      scalesPageToFit,
      allowsFullscreenVideo,
      allowFileAccess,
      saveFormDataDisabled,
      cacheEnabled,
      androidLayerType,
      originWhitelist,
      setSupportMultipleWindows,
      setBuiltInZoomControls,
      setDisplayZoomControls,
      nestedScrollEnabled,
      startInLoadingState,
      onNavigationStateChange,
      onLoadStart,
      onError,
      onLoad,
      onLoadEnd,
      onLoadSubResourceError,
      onLoadProgress,
      onHttpErrorProp,
      onRenderProcessGoneProp,
      onMessageProp,
      onOpenWindowProp,
      renderLoading,
      renderError,
      style,
      containerStyle,
      source,
      nativeConfig,
      onShouldStartLoadWithRequestProp,
      injectedJavaScriptObject,
      otherProps,
    };
  });
  const overScrollMode = computed(() => _bound().overScrollMode);
  const javaScriptEnabled = computed(() => _bound().javaScriptEnabled);
  const thirdPartyCookiesEnabled = computed(
    () => _bound().thirdPartyCookiesEnabled,
  );
  const scalesPageToFit = computed(() => _bound().scalesPageToFit);
  const allowsFullscreenVideo = computed(() => _bound().allowsFullscreenVideo);
  const allowFileAccess = computed(() => _bound().allowFileAccess);
  const saveFormDataDisabled = computed(() => _bound().saveFormDataDisabled);
  const cacheEnabled = computed(() => _bound().cacheEnabled);
  const androidLayerType = computed(() => _bound().androidLayerType);
  const originWhitelist = computed(() => _bound().originWhitelist);
  const setSupportMultipleWindows = computed(
    () => _bound().setSupportMultipleWindows,
  );
  const setBuiltInZoomControls = computed(
    () => _bound().setBuiltInZoomControls,
  );
  const setDisplayZoomControls = computed(
    () => _bound().setDisplayZoomControls,
  );
  const nestedScrollEnabled = computed(() => _bound().nestedScrollEnabled);
  const startInLoadingState = computed(() => _bound().startInLoadingState);
  const onNavigationStateChange = computed(
    () => _bound().onNavigationStateChange,
  );
  const onLoadStart = computed(() => _bound().onLoadStart);
  const onError = computed(() => _bound().onError);
  const onLoad = computed(() => _bound().onLoad);
  const onLoadEnd = computed(() => _bound().onLoadEnd);
  const onLoadSubResourceError = computed(
    () => _bound().onLoadSubResourceError,
  );
  const onLoadProgress = computed(() => _bound().onLoadProgress);
  const onHttpErrorProp = computed(() => _bound().onHttpErrorProp);
  const onRenderProcessGoneProp = computed(
    () => _bound().onRenderProcessGoneProp,
  );
  const onMessageProp = computed(() => _bound().onMessageProp);
  const onOpenWindowProp = computed(() => _bound().onOpenWindowProp);
  const renderLoading = computed(() => _bound().renderLoading);
  const renderError = computed(() => _bound().renderError);
  const style = computed(() => _bound().style);
  const containerStyle = computed(() => _bound().containerStyle);
  const source = computed(() => _bound().source);
  const nativeConfig = computed(() => _bound().nativeConfig);
  const onShouldStartLoadWithRequestProp = computed(
    () => _bound().onShouldStartLoadWithRequestProp,
  );
  const injectedJavaScriptObject = computed(
    () => _bound().injectedJavaScriptObject,
  );
  const otherProps = computed(() => _bound().otherProps);
  const messagingModuleName: string = `WebViewMessageHandler${(uniqueRef += 1)}`;
  const webViewRef: {
    current: import('@symbiote-native/angular').IHostInstance | null;
  } = { current: null };
  const onShouldStartLoadWithRequestCallback = (
    shouldStart: boolean,
    url: string,
    lockIdentifier?: number,
  ) => {
    if (lockIdentifier) {
      RNCWebViewModule.shouldStartLoadWithLockIdentifier(
        shouldStart,
        lockIdentifier,
      );
    } else if (shouldStart && webViewRef.current) {
      Commands.loadUrl(webViewRef.current, url);
    }
  };
  const _useWebViewLogic = injectWebViewLogic({
    onNavigationStateChange: onNavigationStateChange(),
    onLoad: onLoad(),
    onError: onError(),
    onHttpErrorProp: onHttpErrorProp(),
    onLoadSubResourceError: onLoadSubResourceError(),
    onLoadEnd: onLoadEnd(),
    onLoadProgress: onLoadProgress(),
    onLoadStart: onLoadStart(),
    onRenderProcessGoneProp: onRenderProcessGoneProp(),
    onMessageProp: onMessageProp(),
    onOpenWindowProp: onOpenWindowProp(),
    startInLoadingState: startInLoadingState(),
    originWhitelist: originWhitelist(),
    onShouldStartLoadWithRequestProp: onShouldStartLoadWithRequestProp(),
    onShouldStartLoadWithRequestCallback,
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
    clearFormData: () =>
      webViewRef.current && Commands.clearFormData(webViewRef.current),
    clearCache: (includeDiskFiles: boolean) =>
      webViewRef.current &&
      Commands.clearCache(webViewRef.current, includeDiskFiles),
    clearHistory: () =>
      webViewRef.current && Commands.clearHistory(webViewRef.current),
  };

  runEffect(() => {
    const onShouldStartLoadWithRequestSubscription =
      directEventEmitter.addListener(
        'onShouldStartLoadWithRequest',
        (
          event: ShouldStartLoadRequestEvent & {
            messagingModuleName?: string;
          },
        ) => {
          if (event.messagingModuleName === messagingModuleName) {
            const { messagingModuleName: _, ...rest } = event;
            _useWebViewLogic().onShouldStartLoadWithRequest(rest);
          }
        },
      );

    const onMessageSubscription = directEventEmitter.addListener(
      'onMessage',
      (event: WebViewMessageEvent & { messagingModuleName?: string }) => {
        if (event.messagingModuleName === messagingModuleName) {
          const { messagingModuleName: _, ...rest } = event;
          _useWebViewLogic().onMessage(rest);
        }
      },
    );

    return () => {
      onShouldStartLoadWithRequestSubscription.remove();
      onMessageSubscription.remove();
    };
  }, [
    () => messagingModuleName,
    () => _useWebViewLogic().onMessage,
    () => _useWebViewLogic().onShouldStartLoadWithRequest,
  ]);
  const otherView = computed(() => {
    const _useWebViewLogic2 = _useWebViewLogic();
    const _lastErrorEvent = _useWebViewLogic2.lastErrorEvent;
    const _viewState = _useWebViewLogic2.viewState;

    let otherView:
      | TemplateRef<unknown>
      | { type: string | object; props: object; children?: unknown }
      | undefined;
    if (_viewState === 'LOADING') {
      otherView = (renderLoading() || defaultRenderLoading)();
    } else if (_viewState === 'ERROR') {
      invariant(
        _lastErrorEvent != null,
        'lastErrorEvent expected to be non-null',
      );
      if (_lastErrorEvent) {
        otherView = (renderError() || defaultRenderError)(
          _lastErrorEvent.domain,
          _lastErrorEvent.code,
          _lastErrorEvent.description,
        );
      }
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
  runEffect(() => {
    const _source = source();

    if (typeof _source !== 'number' && _source && 'method' in _source) {
      if (_source.method === 'POST' && _source.headers) {
        console.warn(
          'WebView: `source.headers` is not supported when using POST.',
        );
      } else if (_source.method === 'GET' && _source.body) {
        console.warn('WebView: `source.body` is not supported when using GET.');
      }
    }
  }, [() => source()]);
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
      const _useWebViewLogic3 = _useWebViewLogic();
      const _otherProps = otherProps();
      return {
        type: NativeWebView(),
        props: {
          key: 'webViewKey',
          ..._otherProps,
          messagingEnabled: typeof onMessageProp() === 'function',
          messagingModuleName: messagingModuleName,
          hasOnScroll: !!_otherProps.onScroll,
          onLoadingError: _useWebViewLogic3.onLoadingError,
          onLoadingSubResourceError:
            _useWebViewLogic3.onLoadingSubResourceError,
          onLoadingFinish: _useWebViewLogic3.onLoadingFinish,
          onLoadingProgress: _useWebViewLogic3.onLoadingProgress,
          onLoadingStart: _useWebViewLogic3.onLoadingStart,
          onHttpError: _useWebViewLogic3.onHttpError,
          onRenderProcessGone: _useWebViewLogic3.onRenderProcessGone,
          onMessage: _useWebViewLogic3.onMessage,
          onOpenWindow: _useWebViewLogic3.onOpenWindow,
          hasOnOpenWindowEvent: onOpenWindowProp() !== undefined,
          onShouldStartLoadWithRequest:
            _useWebViewLogic3.onShouldStartLoadWithRequest,
          source: sourceResolved(),
          newSource: newSource(),
          style: webViewStyles(),
          overScrollMode: overScrollMode(),
          javaScriptEnabled: javaScriptEnabled(),
          thirdPartyCookiesEnabled: thirdPartyCookiesEnabled(),
          scalesPageToFit: scalesPageToFit(),
          allowsFullscreenVideo: allowsFullscreenVideo(),
          allowFileAccess: allowFileAccess(),
          saveFormDataDisabled: saveFormDataDisabled(),
          cacheEnabled: cacheEnabled(),
          androidLayerType: androidLayerType(),
          setSupportMultipleWindows: setSupportMultipleWindows(),
          setBuiltInZoomControls: setBuiltInZoomControls(),
          setDisplayZoomControls: setDisplayZoomControls(),
          nestedScrollEnabled: nestedScrollEnabled(),
          injectedJavaScriptObject: JSON.stringify(injectedJavaScriptObject()),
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
  AndroidWebViewProps,
  ReturnType<typeof setupWebViewComponent>
> {
  @Input() source?: AndroidWebViewProps['source'] = undefined;
  @Input() javaScriptEnabled?: AndroidWebViewProps['javaScriptEnabled'] =
    undefined;
  @Input()
  javaScriptCanOpenWindowsAutomatically?: AndroidWebViewProps['javaScriptCanOpenWindowsAutomatically'] =
    undefined;
  @Input() containerStyle?: AndroidWebViewProps['containerStyle'] = undefined;
  @Input() renderError?: AndroidWebViewProps['renderError'] = undefined;
  @Input() renderLoading?: AndroidWebViewProps['renderLoading'] = undefined;
  @Input() onScroll?: AndroidWebViewProps['onScroll'] = undefined;
  @Input() onLoad?: AndroidWebViewProps['onLoad'] = undefined;
  @Input() onLoadEnd?: AndroidWebViewProps['onLoadEnd'] = undefined;
  @Input() onLoadStart?: AndroidWebViewProps['onLoadStart'] = undefined;
  @Input() onError?: AndroidWebViewProps['onError'] = undefined;
  @Input() onHttpError?: AndroidWebViewProps['onHttpError'] = undefined;
  @Input()
  onNavigationStateChange?: AndroidWebViewProps['onNavigationStateChange'] =
    undefined;
  @Input() onMessage?: AndroidWebViewProps['onMessage'] = undefined;
  @Input() onLoadProgress?: AndroidWebViewProps['onLoadProgress'] = undefined;
  @Input() startInLoadingState?: AndroidWebViewProps['startInLoadingState'] =
    undefined;
  @Input() injectedJavaScript?: AndroidWebViewProps['injectedJavaScript'] =
    undefined;
  @Input()
  injectedJavaScriptBeforeContentLoaded?: AndroidWebViewProps['injectedJavaScriptBeforeContentLoaded'] =
    undefined;
  @Input()
  injectedJavaScriptForMainFrameOnly?: AndroidWebViewProps['injectedJavaScriptForMainFrameOnly'] =
    undefined;
  @Input()
  injectedJavaScriptBeforeContentLoadedForMainFrameOnly?: AndroidWebViewProps['injectedJavaScriptBeforeContentLoadedForMainFrameOnly'] =
    undefined;
  @Input()
  showsHorizontalScrollIndicator?: AndroidWebViewProps['showsHorizontalScrollIndicator'] =
    undefined;
  @Input()
  showsVerticalScrollIndicator?: AndroidWebViewProps['showsVerticalScrollIndicator'] =
    undefined;
  @Input()
  mediaPlaybackRequiresUserAction?: AndroidWebViewProps['mediaPlaybackRequiresUserAction'] =
    undefined;
  @Input() originWhitelist?: AndroidWebViewProps['originWhitelist'] = undefined;
  @Input()
  onShouldStartLoadWithRequest?: AndroidWebViewProps['onShouldStartLoadWithRequest'] =
    undefined;
  @Input() nativeConfig?: AndroidWebViewProps['nativeConfig'] = undefined;
  @Input() cacheEnabled?: AndroidWebViewProps['cacheEnabled'] = undefined;
  @Input()
  applicationNameForUserAgent?: AndroidWebViewProps['applicationNameForUserAgent'] =
    undefined;
  @Input() basicAuthCredential?: AndroidWebViewProps['basicAuthCredential'] =
    undefined;
  @Input()
  injectedJavaScriptObject?: AndroidWebViewProps['injectedJavaScriptObject'] =
    undefined;
  @Input()
  webviewDebuggingEnabled?: AndroidWebViewProps['webviewDebuggingEnabled'] =
    undefined;
  @Input()
  paymentRequestEnabled?: AndroidWebViewProps['paymentRequestEnabled'] =
    undefined;
  @Input() onContentSizeChange?: AndroidWebViewProps['onContentSizeChange'] =
    undefined;
  @Input() onRenderProcessGone?: AndroidWebViewProps['onRenderProcessGone'] =
    undefined;
  @Input() onOpenWindow?: AndroidWebViewProps['onOpenWindow'] = undefined;
  @Input() cacheMode?: AndroidWebViewProps['cacheMode'] = undefined;
  @Input() overScrollMode?: AndroidWebViewProps['overScrollMode'] = undefined;
  @Input() scalesPageToFit?: AndroidWebViewProps['scalesPageToFit'] = undefined;
  @Input() geolocationEnabled?: AndroidWebViewProps['geolocationEnabled'] =
    undefined;
  @Input()
  allowFileAccessFromFileURLs?: AndroidWebViewProps['allowFileAccessFromFileURLs'] =
    undefined;
  @Input()
  allowUniversalAccessFromFileURLs?: AndroidWebViewProps['allowUniversalAccessFromFileURLs'] =
    undefined;
  @Input() allowFileAccess?: AndroidWebViewProps['allowFileAccess'] = undefined;
  @Input() saveFormDataDisabled?: AndroidWebViewProps['saveFormDataDisabled'] =
    undefined;
  @Input()
  setSupportMultipleWindows?: AndroidWebViewProps['setSupportMultipleWindows'] =
    undefined;
  @Input() androidLayerType?: AndroidWebViewProps['androidLayerType'] =
    undefined;
  @Input()
  thirdPartyCookiesEnabled?: AndroidWebViewProps['thirdPartyCookiesEnabled'] =
    undefined;
  @Input() domStorageEnabled?: AndroidWebViewProps['domStorageEnabled'] =
    undefined;
  @Input() userAgent?: AndroidWebViewProps['userAgent'] = undefined;
  @Input() textZoom?: AndroidWebViewProps['textZoom'] = undefined;
  @Input() mixedContentMode?: AndroidWebViewProps['mixedContentMode'] =
    undefined;
  @Input()
  allowsFullscreenVideo?: AndroidWebViewProps['allowsFullscreenVideo'] =
    undefined;
  @Input() forceDarkOn?: AndroidWebViewProps['forceDarkOn'] = undefined;
  @Input()
  setBuiltInZoomControls?: AndroidWebViewProps['setBuiltInZoomControls'] =
    undefined;
  @Input()
  setDisplayZoomControls?: AndroidWebViewProps['setDisplayZoomControls'] =
    undefined;
  @Input() nestedScrollEnabled?: AndroidWebViewProps['nestedScrollEnabled'] =
    undefined;
  @Input() minimumFontSize?: AndroidWebViewProps['minimumFontSize'] = undefined;
  @Input() downloadingMessage?: AndroidWebViewProps['downloadingMessage'] =
    undefined;
  @Input()
  lackPermissionToDownloadMessage?: AndroidWebViewProps['lackPermissionToDownloadMessage'] =
    undefined;
  @Input() allowsProtectedMedia?: AndroidWebViewProps['allowsProtectedMedia'] =
    undefined;
  @Input()
  onLoadSubResourceError?: AndroidWebViewProps['onLoadSubResourceError'] =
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
  clearFormData(
    ...args: Parameters<
      ReturnType<typeof setupWebViewComponent>['handle']['clearFormData']
    >
  ): ReturnType<
    ReturnType<typeof setupWebViewComponent>['handle']['clearFormData']
  > {
    return this.scope.handle.clearFormData(...args);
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
  clearHistory(
    ...args: Parameters<
      ReturnType<typeof setupWebViewComponent>['handle']['clearHistory']
    >
  ): ReturnType<
    ReturnType<typeof setupWebViewComponent>['handle']['clearHistory']
  > {
    return this.scope.handle.clearHistory(...args);
  }
  protected readonly setup = setupWebViewComponent;
}

const isFileUploadSupported = async () => true;

const WebView = Object.assign(WebViewComponent, { isFileUploadSupported });

export default WebView;
