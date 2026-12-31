import {
  type IOSWebViewProps,
  type AndroidWebViewProps,
  type WindowsWebViewProps,
} from './WebViewTypes';
export type WebViewProps = IOSWebViewProps &
  AndroidWebViewProps &
  WindowsWebViewProps;
export { default as WebView } from './WebView.svelte';
export { default } from './WebView.svelte';
