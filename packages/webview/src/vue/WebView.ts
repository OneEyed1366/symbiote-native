import { defineComponent, h } from '@vue/runtime-core';
import { type IOSWebViewProps, type AndroidWebViewProps, type WindowsWebViewProps } from './WebViewTypes';
import styles from '../core/WebView.styles';
type IWebViewProps = IOSWebViewProps & AndroidWebViewProps & WindowsWebViewProps;
export type { IWebViewProps as WebViewProps };
const WebView = defineComponent(() => {
  return () => h('view', { style: styles.flexStart }, [
    h('text', { style: styles.colorRed }, 'React Native WebView does not support this platform.'),
  ]);
}, {
  name: "WebView",
  props: []
});
export { WebView };
export default WebView;
