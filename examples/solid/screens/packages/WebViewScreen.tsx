import { createSignal } from 'solid-js';
import type { WebViewMessageEvent } from '../../scratch/generated/webview/WebViewTypes';
import { registerComponent } from '@symbiote-native/engine';
import { StyleSheet } from '@symbiote-native/solid';
import WebView from '../../scratch/generated/webview';
import { ActionButton } from '../../components/ActionButton';
import { LINE_COLOR, NAV_LINE } from '../../navigation-lines';
import { ROUTE_NAME } from '../../routes';
import { PackageCardHeader, renderPackagePanel } from './PackagePanel';

const STRUCTURE = LINE_COLOR[NAV_LINE.Structure];
const webViewStyles = StyleSheet.create({
  surface: { backgroundColor: '#09131f' },
});

registerComponent('RNCWebView', {
  events: [
    'Message',
    'LoadingStart',
    'LoadingFinish',
    'LoadingError',
    'LoadingProgress',
    'ShouldStartLoadWithRequest',
  ].map(name => ({
    raw: `top${name}`,
    listener: name.charAt(0).toLowerCase() + name.slice(1),
    direct: true,
  })),
});

function buildLocalPage(number: number) {
  const label = `Page ${number}`;
  return {
    html: `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box;margin:0}html,body{width:100%;height:100%;background:#09131f;color:#fff;font:600 18px -apple-system,system-ui,sans-serif}body{display:flex;align-items:center;justify-content:center}.chip{background:#13243a;border:1px solid #4fd1a5;border-radius:12px;padding:12px 20px;color:#4fd1a5;letter-spacing:.02em}</style></head><body><div class="chip">${label}</div><script>window.ReactNativeWebView.postMessage(${JSON.stringify(label)})</script></body></html>`,
  };
}

export function WebViewScreen() {
  const [pageNumber, setPageNumber] = createSignal(1);
  const [message, receive] = createSignal('Waiting');
  const currentPage = () => buildLocalPage(pageNumber());
  function onNextPage() {
    setPageNumber(page => 3 - page);
  }
  function onMessage(event: WebViewMessageEvent) {
    receive(event.nativeEvent.data);
  }
  return renderPackagePanel({
    route: ROUTE_NAME.WebView,
    title: 'WebView',
    body: 'Load a styled local document and verify the postMessage payload it sends back.',
    content: (
      <>
        <PackageCardHeader
          eyebrow="BRIDGE CHANNEL"
          title="postMessage roundtrip"
          pillText="LOCAL HTML"
          pillColor={STRUCTURE}
        />
        <view class="pkg-metric-tile">
          <text class="pkg-eyebrow">RECEIVED PAYLOAD</text>
          <text class="pkg-metric-value" testID="message">
            {message()}
          </text>
        </view>
        <view class="pkg-stage-flush">
          <view class="pkg-browser-bar">
            <view class="pkg-browser-dot" />
            <text class="pkg-browser-url">{`about:srcdoc · page-${pageNumber()}`}</text>
          </view>
          <view class="pkg-webview-frame">
            <WebView
              style={webViewStyles.surface}
              containerStyle={webViewStyles.surface}
              source={currentPage()}
              originWhitelist={['*']}
              onMessage={onMessage}
            />
          </view>
        </view>
        <ActionButton
          color={STRUCTURE}
          title="Next page"
          testID="next-page"
          onPress={onNextPage}
        />
      </>
    ),
  });
}
