import React from 'react';
import type { IOSWebViewProps, AndroidWebViewProps, WindowsWebViewProps } from './WebViewTypes';
import styles from '../core/WebView.styles';
export type WebViewProps = IOSWebViewProps & AndroidWebViewProps & WindowsWebViewProps;
const WebView: React.FunctionComponent<WebViewProps> = () => <view style={styles.flexStart}>
    <text style={styles.colorRed}>React Native WebView does not support this platform.</text>
  </view>;
export { WebView };
export default WebView;
