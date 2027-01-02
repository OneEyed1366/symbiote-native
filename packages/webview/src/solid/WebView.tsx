import { type IOSWebViewProps, type AndroidWebViewProps, type WindowsWebViewProps } from './WebViewTypes';
import styles from '../core/WebView.styles';
export type WebViewProps = IOSWebViewProps & AndroidWebViewProps & WindowsWebViewProps;
const WebView = () => {
  return <view style={styles.flexStart}>
    <text style={styles.colorRed}>React Native WebView does not support this platform.</text>
  </view>;
};
export { WebView };
export default WebView;
