import { createSetter } from '@symbiote-native/engine/port-runtime';
import { drawData } from '@symbiote-native/engine/port-runtime';
import escapeStringRegexp from 'escape-string-regexp';
import { Linking, Platform } from '@symbiote-native/svelte';
import {
  type OnShouldStartLoadWithRequest,
  type ShouldStartLoadRequestEvent,
  type WebViewError,
  type WebViewErrorEvent,
  type WebViewHttpErrorEvent,
  type WebViewMessageEvent,
  type WebViewNavigation,
  type WebViewNavigationEvent,
  type WebViewOpenWindowEvent,
  type WebViewProgressEvent,
  type WebViewRenderProcessGoneEvent,
  type WebViewTerminatedEvent,
} from './WebViewTypes';
import styles from '../core/WebView.styles';
const defaultOriginWhitelist = ['http://*', 'https://*'] as const;
const extractOrigin = (url: string): string => {
  const result = /^[A-Za-z][A-Za-z0-9+\-.]+:(\/\/)?[^/]*/.exec(url);
  return result === null ? '' : result[0];
};
const originWhitelistToRegex = (originWhitelist: string): string =>
  `^${escapeStringRegexp(originWhitelist).replace(/\\\*/g, '.*')}`;
const passesWhitelist = (compiledWhitelist: readonly string[], url: string) => {
  const origin = extractOrigin(url);
  return compiledWhitelist.some(x => new RegExp(x).test(origin));
};
const compileWhitelist = (
  originWhitelist: readonly string[],
): readonly string[] =>
  ['about:blank', ...(originWhitelist || [])].map(originWhitelistToRegex);
const createOnShouldStartLoadWithRequest = (
  loadRequest: (
    shouldStart: boolean,
    url: string,
    lockIdentifier: number,
  ) => void,
  originWhitelist: readonly string[],
  onShouldStartLoadWithRequest?: OnShouldStartLoadWithRequest,
) => {
  return ({ nativeEvent }: ShouldStartLoadRequestEvent) => {
    let shouldStart = true;
    const { url, lockIdentifier } = nativeEvent;
    if (!passesWhitelist(compileWhitelist(originWhitelist), url)) {
      Linking.canOpenURL(url)
        .then(async supported => {
          if (supported) {
            return Linking.openURL(url);
          }
          console.warn(`Can't open url: ${url}`);
          return undefined;
        })
        .catch((e: unknown) => {
          console.warn('Error opening URL: ', e);
        });
      shouldStart = false;
    } else if (onShouldStartLoadWithRequest) {
      shouldStart = onShouldStartLoadWithRequest(nativeEvent);
    }
    loadRequest(shouldStart, url, lockIdentifier);
  };
};
const defaultRenderLoading = () =>
  drawData({
    type: 'view',
    props: {
      style: styles.loadingOrErrorView,
    },
    children: drawData({
      type: 'activity-indicator',
      props: {},
    }),
  });
const defaultRenderError = (
  errorDomain: string | undefined,
  errorCode: number,
  errorDesc: string,
) =>
  drawData({
    type: 'view',
    props: {
      style: styles.loadingOrErrorView,
    },
    children: [
      drawData({
        type: 'text',
        props: {
          style: styles.errorTextTitle,
        },
        children: 'Error loading page',
      }),
      drawData({
        type: 'text',
        props: {
          style: styles.errorText,
        },
        children: `Domain: ${errorDomain}`,
      }),
      drawData({
        type: 'text',
        props: {
          style: styles.errorText,
        },
        children: `Error Code: ${errorCode}`,
      }),
      drawData({
        type: 'text',
        props: {
          style: styles.errorText,
        },
        children: `Description: ${errorDesc}`,
      }),
    ],
  });
export {
  defaultOriginWhitelist,
  createOnShouldStartLoadWithRequest,
  defaultRenderLoading,
  defaultRenderError,
};
export function useWebViewLogic({
  startInLoadingState,
  onNavigationStateChange,
  onLoadStart,
  onLoad,
  onLoadProgress,
  onLoadEnd,
  onError,
  onLoadSubResourceError,
  onHttpErrorProp,
  onMessageProp,
  onOpenWindowProp,
  onRenderProcessGoneProp,
  onContentProcessDidTerminateProp,
  originWhitelist,
  onShouldStartLoadWithRequestProp,
  onShouldStartLoadWithRequestCallback,
}: {
  startInLoadingState?: boolean;
  onNavigationStateChange?: (event: WebViewNavigation) => void;
  onLoadStart?: (event: WebViewNavigationEvent) => void;
  onLoad?: (event: WebViewNavigationEvent) => void;
  onLoadProgress?: (event: WebViewProgressEvent) => void;
  onLoadEnd?: (event: WebViewNavigationEvent | WebViewErrorEvent) => void;
  onError?: (event: WebViewErrorEvent) => void;
  onLoadSubResourceError?: (event: WebViewErrorEvent) => void;
  onHttpErrorProp?: (event: WebViewHttpErrorEvent) => void;
  onMessageProp?: (event: WebViewMessageEvent) => void;
  onOpenWindowProp?: (event: WebViewOpenWindowEvent) => void;
  onRenderProcessGoneProp?: (event: WebViewRenderProcessGoneEvent) => void;
  onContentProcessDidTerminateProp?: (event: WebViewTerminatedEvent) => void;
  originWhitelist: readonly string[];
  onShouldStartLoadWithRequestProp?: OnShouldStartLoadWithRequest;
  onShouldStartLoadWithRequestCallback: (
    shouldStart: boolean,
    url: string,
    lockIdentifier?: number,
  ) => void;
}) {
  let viewState = $state.raw<'IDLE' | 'LOADING' | 'ERROR'>(
    startInLoadingState ? 'LOADING' : 'IDLE',
  );
  const setViewState = createSetter(
    () => viewState,
    _next => {
      viewState = _next;
    },
  );
  let lastErrorEvent = $state.raw<WebViewError | null>(null);
  const startUrl: {
    current: string | null | null;
  } = {
    current: null,
  };
  const updateNavigationState = (event: WebViewNavigationEvent) => {
    onNavigationStateChange?.(event.nativeEvent);
  };
  const onLoadingStart = (event: WebViewNavigationEvent) => {
    startUrl.current = event.nativeEvent.url;
    onLoadStart?.(event);
    updateNavigationState(event);
  };
  const onLoadingError = (event: WebViewErrorEvent) => {
    event.persist();
    if (onError) {
      onError(event);
    } else {
      console.warn('Encountered an error loading page', event.nativeEvent);
    }
    onLoadEnd?.(event);
    if (event.isDefaultPrevented()) {
      return;
    }
    setViewState('ERROR');
    lastErrorEvent = event.nativeEvent;
  };
  const onLoadingSubResourceError = (event: WebViewErrorEvent) => {
    onLoadSubResourceError?.(event);
  };
  const onHttpError = (event: WebViewHttpErrorEvent) => {
    onHttpErrorProp?.(event);
  };
  const onRenderProcessGone = (event: WebViewRenderProcessGoneEvent) => {
    onRenderProcessGoneProp?.(event);
  };
  const onContentProcessDidTerminate = (event: WebViewTerminatedEvent) => {
    onContentProcessDidTerminateProp?.(event);
  };
  const onLoadingFinish = (event: WebViewNavigationEvent) => {
    onLoad?.(event);
    onLoadEnd?.(event);
    const {
      nativeEvent: { url },
    } = event;
    if (Platform.OS !== 'android' || url === startUrl.current) {
      setViewState('IDLE');
    }
    updateNavigationState(event);
  };
  const onMessage = (event: WebViewMessageEvent) => {
    onMessageProp?.(event);
  };
  const onLoadingProgress = (event: WebViewProgressEvent) => {
    const {
      nativeEvent: { progress },
    } = event;
    if (Platform.OS === 'android' && progress === 1) {
      setViewState(prevViewState =>
        prevViewState === 'LOADING' ? 'IDLE' : prevViewState,
      );
    }
    onLoadProgress?.(event);
  };
  const onShouldStartLoadWithRequest = $derived.by(() =>
    createOnShouldStartLoadWithRequest(
      onShouldStartLoadWithRequestCallback,
      originWhitelist,
      onShouldStartLoadWithRequestProp,
    ),
  );
  const onOpenWindow = (event: WebViewOpenWindowEvent) => {
    onOpenWindowProp?.(event);
  };
  return {
    get current() {
      return {
        onShouldStartLoadWithRequest: onShouldStartLoadWithRequest,
        onLoadingStart,
        onLoadingProgress,
        onLoadingError,
        onLoadingSubResourceError,
        onLoadingFinish,
        onHttpError,
        onRenderProcessGone,
        onContentProcessDidTerminate,
        onMessage,
        onOpenWindow,
        viewState: viewState,
        setViewState,
        lastErrorEvent: lastErrorEvent,
      };
    },
  };
}
