<script lang="ts">
  import WebView from '../scratch/generated/webview';
  import PackagePanel from './PackagePanel.svelte';
  import ActionButton from '../components/ActionButton.svelte';
  import { LINE_COLOR } from '../navigation-lines';
  import { ROUTE_NAME } from '../routes';
  let page = $state(1);
  let message = $state('Waiting');
  const source = $derived({
    html: `<meta name="viewport" content="width=device-width"><body style="font:24px system-ui;text-align:center">Page ${page}<script>window.ReactNativeWebView.postMessage(document.body.firstChild.textContent)<\/script>`,
  });
</script>

<PackagePanel
  route={ROUTE_NAME.WebView}
  title="WebView"
  body="Compare the local page with the message it sends to the app."
>
  <text class="hero-title" testID="message">{message}</text>
  <view class="package-preview">
    <WebView
      {source}
      originWhitelist={['*']}
      onMessage={event => {
        message = event.nativeEvent.data;
      }}
    />
  </view>
  <ActionButton
    color={LINE_COLOR.presentation}
    title="Next page"
    testID="next-page"
    onPress={() => (page = page === 1 ? 2 : 1)}
  />
</PackagePanel>
