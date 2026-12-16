import { defineComponent } from '@vue/runtime-core';
import { type IOSWebViewProps, type AndroidWebViewProps, type WindowsWebViewProps } from './WebViewTypes';
import styles from './WebView.styles';
export type WebViewProps = IOSWebViewProps & AndroidWebViewProps & WindowsWebViewProps;
const WebView = defineComponent((props, {
  slots
}) => {
  return () => <view style={styles.flexStart}>
    <text style={styles.colorRed}>React Native WebView does not support this platform.</text>
  </view>;
}, {
  name: "WebView",
  props: []
});
export { WebView };
export default WebView;
