import { TemplateRef } from '@angular/core';
import type { ComponentProps } from 'react';
import {
  type NativeMethodsMixin,
  type UIManagerStatic,
  type NativeScrollEvent,
} from 'react-native';
import type {
  INativeSyntheticEvent as NativeSyntheticEvent,
  IElementProps as _ViewProps,
  IStyleProp as StyleProp,
  IViewStyle as ViewStyle,
} from '@symbiote-native/angular';
type ViewProps = Omit<
  _ViewProps,
  | 'onPress'
  | 'onPressIn'
  | 'onPressOut'
  | 'onPressMove'
  | 'onLongPress'
  | 'style'
  | 'styleProp'
> & {
  style?: import('@symbiote-native/angular').IStyleProp<
    import('@symbiote-native/angular').IViewStyle
  >;
};
import type NativeWebViewComponent from './RNCWebViewNativeComponent';
type WebViewCommands =
  | 'goForward'
  | 'goBack'
  | 'reload'
  | 'stopLoading'
  | 'postMessage'
  | 'injectJavaScript'
  | 'loadUrl'
  | 'requestFocus'
  | 'clearCache';
type AndroidWebViewCommands = 'clearHistory' | 'clearFormData';
interface RNCWebViewUIManager<Commands extends string> extends UIManagerStatic {
  getViewManagerConfig: (name: string) => {
    Commands: { [key in Commands]: number };
  };
}
export type RNCWebViewUIManagerAndroid = RNCWebViewUIManager<
  WebViewCommands | AndroidWebViewCommands
>;
export type RNCWebViewUIManagerIOS = RNCWebViewUIManager<WebViewCommands>;
export type RNCWebViewUIManagerMacOS = RNCWebViewUIManager<WebViewCommands>;
export type RNCWebViewUIManagerWindows = RNCWebViewUIManager<WebViewCommands>;
type WebViewState = 'IDLE' | 'LOADING' | 'ERROR';
interface BaseState {
  viewState: WebViewState;
}
interface NormalState extends BaseState {
  viewState: 'IDLE' | 'LOADING';
  lastErrorEvent: WebViewError | null;
}
interface ErrorState extends BaseState {
  viewState: 'ERROR';
  lastErrorEvent: WebViewError;
}
export type State = NormalState | ErrorState;
type Constructor<T> = new (...args: any[]) => T;
export declare class NativeWebViewMacOSComponent {
  props: MacOSNativeWebViewProps;
}
declare const NativeWebViewMacOSBase: Constructor<NativeMethodsMixin> &
  typeof NativeWebViewMacOSComponent;
export class NativeWebViewMacOS extends NativeWebViewMacOSBase {}
export declare class NativeWebViewWindowsComponent {
  props: WindowsNativeWebViewProps;
}
declare const NativeWebViewWindowsBase: Constructor<NativeMethodsMixin> &
  typeof NativeWebViewWindowsComponent;
export class NativeWebViewWindows extends NativeWebViewWindowsBase {}
export interface ContentInsetProp {
  top?: number;
  left?: number;
  bottom?: number;
  right?: number;
}
export interface WebViewNativeEvent {
  url: string;
  loading: boolean;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  lockIdentifier: number;
}
export interface WebViewNativeProgressEvent extends WebViewNativeEvent {
  progress: number;
}
export interface WebViewNavigation extends WebViewNativeEvent {
  navigationType:
    | 'click'
    | 'formsubmit'
    | 'backforward'
    | 'reload'
    | 'formresubmit'
    | 'other';
  mainDocumentURL?: string;
}
export interface ShouldStartLoadRequest extends WebViewNavigation {
  isTopFrame: boolean;
}
export interface FileDownload {
  downloadUrl: string;
}
export type DecelerationRateConstant = 'normal' | 'fast';
export interface WebViewMessage extends WebViewNativeEvent {
  data: string;
}
export interface WebViewError extends WebViewNativeEvent {
  domain?: string;
  code: number;
  description: string;
}
export interface WebViewHttpError extends WebViewNativeEvent {
  description: string;
  statusCode: number;
}
export interface WebViewRenderProcessGoneDetail {
  didCrash: boolean;
}
export interface WebViewOpenWindow {
  targetUrl: string;
}
export type WebViewEvent = NativeSyntheticEvent<WebViewNativeEvent>;
export type WebViewProgressEvent =
  NativeSyntheticEvent<WebViewNativeProgressEvent>;
export type WebViewNavigationEvent = NativeSyntheticEvent<WebViewNavigation>;
export type ShouldStartLoadRequestEvent =
  NativeSyntheticEvent<ShouldStartLoadRequest>;
export type FileDownloadEvent = NativeSyntheticEvent<FileDownload>;
export type WebViewMessageEvent = NativeSyntheticEvent<WebViewMessage>;
export type WebViewErrorEvent = NativeSyntheticEvent<WebViewError>;
export type WebViewTerminatedEvent = NativeSyntheticEvent<WebViewNativeEvent>;
export type WebViewHttpErrorEvent = NativeSyntheticEvent<WebViewHttpError>;
export type WebViewRenderProcessGoneEvent =
  NativeSyntheticEvent<WebViewRenderProcessGoneDetail>;
export type WebViewOpenWindowEvent = NativeSyntheticEvent<WebViewOpenWindow>;
export type WebViewScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;
export type DataDetectorTypes =
  | 'phoneNumber'
  | 'link'
  | 'address'
  | 'calendarEvent'
  | 'trackingNumber'
  | 'flightNumber'
  | 'lookupSuggestion'
  | 'none'
  | 'all';
export type OverScrollModeType = 'always' | 'content' | 'never';
export type CacheMode =
  | 'LOAD_DEFAULT'
  | 'LOAD_CACHE_ONLY'
  | 'LOAD_CACHE_ELSE_NETWORK'
  | 'LOAD_NO_CACHE';
export type AndroidLayerType = 'none' | 'software' | 'hardware';
export type IndicatorStyleType = 'default' | 'black' | 'white';
export interface WebViewSourceUri {
  uri: string;
  method?: string;
  headers?: object;
  body?: string;
}
export interface WebViewSourceHtml {
  html: string;
  baseUrl?: string;
}
export interface WebViewCustomMenuItems {
  key: string;
  label: string;
}
export declare type SuppressMenuItem =
  | 'cut'
  | 'copy'
  | 'paste'
  | 'replace'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'select'
  | 'selectAll'
  | 'translate'
  | 'lookup'
  | 'share';
export type WebViewSource = WebViewSourceUri | WebViewSourceHtml;
export interface ViewManager {
  shouldStartLoadWithLockIdentifier: (...args: unknown[]) => unknown;
}
export interface WebViewNativeConfig {
  component?: string;
  props?: object;
  viewManager?: ViewManager;
}
export type OnShouldStartLoadWithRequest = (
  event: ShouldStartLoadRequest,
) => boolean;
export interface BasicAuthCredential {
  username: string;
  password: string;
}
export interface CommonNativeWebViewProps extends ViewProps {
  cacheEnabled?: boolean;
  incognito?: boolean;
  injectedJavaScript?: string;
  injectedJavaScriptBeforeContentLoaded?: string;
  injectedJavaScriptForMainFrameOnly?: boolean;
  injectedJavaScriptBeforeContentLoadedForMainFrameOnly?: boolean;
  javaScriptCanOpenWindowsAutomatically?: boolean;
  mediaPlaybackRequiresUserAction?: boolean;
  webviewDebuggingEnabled?: boolean;
  messagingEnabled: boolean;
  onScroll?: (event: WebViewScrollEvent) => void;
  onLoadingError: (event: WebViewErrorEvent) => void;
  onLoadingFinish: (event: WebViewNavigationEvent) => void;
  onLoadingProgress: (event: WebViewProgressEvent) => void;
  onLoadingStart: (event: WebViewNavigationEvent) => void;
  onHttpError: (event: WebViewHttpErrorEvent) => void;
  onMessage: (event: WebViewMessageEvent) => void;
  onShouldStartLoadWithRequest: (event: ShouldStartLoadRequestEvent) => void;
  showsHorizontalScrollIndicator?: boolean;
  showsVerticalScrollIndicator?: boolean;
  paymentRequestEnabled?: boolean;
  source: any;
  userAgent?: string;
  applicationNameForUserAgent?: string;
  basicAuthCredential?: BasicAuthCredential;
}
export declare type ContentInsetAdjustmentBehavior =
  'automatic' | 'scrollableAxes' | 'never' | 'always';
export declare type MediaCapturePermissionGrantType =
  | 'grantIfSameHostElsePrompt'
  | 'grantIfSameHostElseDeny'
  | 'deny'
  | 'grant'
  | 'prompt';
export declare type ContentMode = 'recommended' | 'mobile' | 'desktop';
export interface MacOSNativeWebViewProps extends CommonNativeWebViewProps {
  allowingReadAccessToURL?: string;
  allowFileAccessFromFileURLs?: boolean;
  allowUniversalAccessFromFileURLs?: boolean;
  allowsBackForwardNavigationGestures?: boolean;
  allowsInlineMediaPlayback?: boolean;
  allowsPictureInPictureMediaPlayback?: boolean;
  allowsAirPlayForMediaPlayback?: boolean;
  allowsLinkPreview?: boolean;
  automaticallyAdjustContentInsets?: boolean;
  bounces?: boolean;
  contentInset?: ContentInsetProp;
  contentInsetAdjustmentBehavior?: ContentInsetAdjustmentBehavior;
  directionalLockEnabled?: boolean;
  hideKeyboardAccessoryView?: boolean;
  javaScriptEnabled?: boolean;
  pagingEnabled?: boolean;
  scrollEnabled?: boolean;
  useSharedProcessPool?: boolean;
  onContentProcessDidTerminate?: (event: WebViewTerminatedEvent) => void;
}
export interface WindowsNativeWebViewProps extends CommonNativeWebViewProps {
  testID?: string;
  linkHandlingEnabled?: boolean;
  onOpenWindow?: (event: WebViewOpenWindowEvent) => void;
  onSourceChanged?: (event: WebViewNavigationEvent) => void;
}
export interface WindowsWebViewProps extends WebViewSharedProps {
  useWebView2?: boolean;
  onOpenWindow?: (event: WebViewOpenWindowEvent) => void;
  onSourceChanged?: (event: WebViewNavigationEvent) => void;
}
export interface IOSWebViewProps extends WebViewSharedProps {
  incognito?: boolean;
  bounces?: boolean;
  decelerationRate?: DecelerationRateConstant | number;
  scrollEnabled?: boolean;
  pagingEnabled?: boolean;
  automaticallyAdjustContentInsets?: boolean;
  automaticallyAdjustsScrollIndicatorInsets?: boolean;
  contentInsetAdjustmentBehavior?: ContentInsetAdjustmentBehavior;
  contentInset?: ContentInsetProp;
  contentMode?: ContentMode;
  readonly dataDetectorTypes?: DataDetectorTypes | DataDetectorTypes[];
  allowsInlineMediaPlayback?: boolean;
  allowsPictureInPictureMediaPlayback?: boolean;
  allowsAirPlayForMediaPlayback?: boolean;
  hideKeyboardAccessoryView?: boolean;
  removeIosKeyboardObserver?: boolean;
  allowsBackForwardNavigationGestures?: boolean;
  useSharedProcessPool?: boolean;
  userAgent?: string;
  allowsLinkPreview?: boolean;
  sharedCookiesEnabled?: boolean;
  ignoreSilentHardwareSwitch?: boolean;
  autoManageStatusBarEnabled?: boolean;
  directionalLockEnabled?: boolean;
  keyboardDisplayRequiresUserAction?: boolean;
  allowingReadAccessToURL?: string;
  allowFileAccessFromFileURLs?: boolean;
  allowUniversalAccessFromFileURLs?: boolean;
  onContentProcessDidTerminate?: (event: WebViewTerminatedEvent) => void;
  onOpenWindow?: (event: WebViewOpenWindowEvent) => void;
  injectedJavaScriptForMainFrameOnly?: boolean;
  injectedJavaScriptBeforeContentLoadedForMainFrameOnly?: boolean;
  pullToRefreshEnabled?: boolean;
  refreshControlLightMode?: boolean;
  indicatorStyle?: IndicatorStyleType;
  onFileDownload?: (event: FileDownloadEvent) => void;
  limitsNavigationsToAppBoundDomains?: boolean;
  textInteractionEnabled?: boolean;
  mediaCapturePermissionGrantType?: MediaCapturePermissionGrantType;
  enableApplePay?: boolean;
  menuItems?: WebViewCustomMenuItems[];
  suppressMenuItems?: SuppressMenuItem[];
  onCustomMenuSelection?: (event: {
    nativeEvent: {
      label: string;
      key: string;
      selectedText: string;
    };
  }) => void;
  fraudulentWebsiteWarningEnabled?: boolean;
}
export interface MacOSWebViewProps extends WebViewSharedProps {
  incognito?: boolean;
  bounces?: boolean;
  scrollEnabled?: boolean;
  pagingEnabled?: boolean;
  automaticallyAdjustContentInsets?: boolean;
  contentInsetAdjustmentBehavior?: ContentInsetAdjustmentBehavior;
  contentInset?: ContentInsetProp;
  allowsInlineMediaPlayback?: boolean;
  allowsPictureInPictureMediaPlayback?: boolean;
  allowsAirPlayForMediaPlayback?: boolean;
  hideKeyboardAccessoryView?: boolean;
  allowsBackForwardNavigationGestures?: boolean;
  useSharedProcessPool?: boolean;
  userAgent?: string;
  allowsLinkPreview?: boolean;
  sharedCookiesEnabled?: boolean;
  directionalLockEnabled?: boolean;
  keyboardDisplayRequiresUserAction?: boolean;
  allowingReadAccessToURL?: string;
  allowFileAccessFromFileURLs?: boolean;
  allowUniversalAccessFromFileURLs?: boolean;
  onContentProcessDidTerminate?: (event: WebViewTerminatedEvent) => void;
}
export interface AndroidWebViewProps extends WebViewSharedProps {
  onNavigationStateChange?: (event: WebViewNavigation) => void;
  onContentSizeChange?: (event: WebViewEvent) => void;
  onRenderProcessGone?: (event: WebViewRenderProcessGoneEvent) => void;
  onOpenWindow?: (event: WebViewOpenWindowEvent) => void;
  cacheMode?: CacheMode;
  overScrollMode?: OverScrollModeType;
  scalesPageToFit?: boolean;
  geolocationEnabled?: boolean;
  allowFileAccessFromFileURLs?: boolean;
  allowUniversalAccessFromFileURLs?: boolean;
  allowFileAccess?: boolean;
  saveFormDataDisabled?: boolean;
  setSupportMultipleWindows?: boolean;
  androidLayerType?: AndroidLayerType;
  thirdPartyCookiesEnabled?: boolean;
  domStorageEnabled?: boolean;
  userAgent?: string;
  textZoom?: number;
  mixedContentMode?: 'never' | 'always' | 'compatibility';
  allowsFullscreenVideo?: boolean;
  forceDarkOn?: boolean;
  setBuiltInZoomControls?: boolean;
  setDisplayZoomControls?: boolean;
  nestedScrollEnabled?: boolean;
  minimumFontSize?: number;
  downloadingMessage?: string;
  lackPermissionToDownloadMessage?: string;
  allowsProtectedMedia?: boolean;
  onLoadSubResourceError?: (event: WebViewErrorEvent) => void;
}
export interface WebViewSharedProps extends ViewProps {
  source?: WebViewSource;
  javaScriptEnabled?: boolean;
  javaScriptCanOpenWindowsAutomatically?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  renderError?: (
    errorDomain: string | undefined,
    errorCode: number,
    errorDesc: string,
  ) =>
    | TemplateRef<unknown>
    | {
        type: string | object;
        props: object;
        children?: unknown;
      };
  renderLoading?: () =>
    | TemplateRef<unknown>
    | {
        type: string | object;
        props: object;
        children?: unknown;
      };
  onScroll?: ComponentProps<typeof NativeWebViewComponent>['onScroll'];
  onLoad?: (event: WebViewNavigationEvent) => void;
  onLoadEnd?: (event: WebViewNavigationEvent | WebViewErrorEvent) => void;
  onLoadStart?: (event: WebViewNavigationEvent) => void;
  onError?: (event: WebViewErrorEvent) => void;
  onHttpError?: (event: WebViewHttpErrorEvent) => void;
  onNavigationStateChange?: (event: WebViewNavigation) => void;
  onMessage?: (event: WebViewMessageEvent) => void;
  onLoadProgress?: (event: WebViewProgressEvent) => void;
  startInLoadingState?: boolean;
  injectedJavaScript?: string;
  injectedJavaScriptBeforeContentLoaded?: string;
  injectedJavaScriptForMainFrameOnly?: boolean;
  injectedJavaScriptBeforeContentLoadedForMainFrameOnly?: boolean;
  showsHorizontalScrollIndicator?: boolean;
  showsVerticalScrollIndicator?: boolean;
  mediaPlaybackRequiresUserAction?: boolean;
  readonly originWhitelist?: string[];
  onShouldStartLoadWithRequest?: OnShouldStartLoadWithRequest;
  nativeConfig?: WebViewNativeConfig;
  cacheEnabled?: boolean;
  applicationNameForUserAgent?: string;
  basicAuthCredential?: BasicAuthCredential;
  injectedJavaScriptObject?: object;
  webviewDebuggingEnabled?: boolean;
  paymentRequestEnabled?: boolean;
}
