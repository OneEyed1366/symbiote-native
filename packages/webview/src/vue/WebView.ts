import { defineComponent, h } from '@vue/runtime-core';
import { type IOSWebViewProps, type AndroidWebViewProps, type WindowsWebViewProps } from './WebViewTypes';
import styles from '../core/WebView.styles';
export type WebViewProps = IOSWebViewProps & AndroidWebViewProps & WindowsWebViewProps;
const WebView = defineComponent((props, {
  slots
}) => {
  return () => h('view', { style: styles.flexStart }, [
    h('text', { style: styles.colorRed }, 'React Native WebView does not support this platform.'),
  ]);
}, {
  name: "WebView",
  props: []
});
export { WebView };
export default WebView;
