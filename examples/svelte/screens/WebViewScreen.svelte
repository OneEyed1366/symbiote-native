<script lang="ts">
  import WebView from '@symbiote-native/webview/svelte';
  import PackageCardHeader from './PackageCardHeader.svelte';
  import PackagePanel from './PackagePanel.svelte';
  import ActionButton from '../components/ActionButton.svelte';
  import { LINE_COLOR } from '../navigation-lines';
  import { ROUTE_NAME } from '../routes';
  import { buildLocalPage } from './local-page';
  let page = $state(1);
  let message = $state('Waiting');
  const surface = { backgroundColor: '#09131f' };
  const source = $derived(buildLocalPage(page));
</script>

<PackagePanel
  route={ROUTE_NAME.WebView}
  title="WebView"
  body="Load a styled local document and verify the postMessage payload it sends back."
>
  <view class="pkg-card">
    <PackageCardHeader
      eyebrow="BRIDGE CHANNEL"
      title="postMessage roundtrip"
      pillText="LOCAL HTML"
      pillColor={LINE_COLOR.structure}
    />
    <view class="pkg-metric-tile">
      <text class="pkg-eyebrow">RECEIVED PAYLOAD</text>
      <text class="pkg-metric-value" testID="message">
        {message}
      </text>
    </view>
    <view class="pkg-stage-flush">
      <view class="pkg-browser-bar">
        <view class="pkg-browser-dot" />
        <text class="pkg-browser-url">{`about:srcdoc · page-${page}`}</text>
      </view>
      <view class="pkg-webview-frame">
        <WebView
          style={surface}
          containerStyle={surface}
          {source}
          originWhitelist={['*']}
          onMessage={event => {
            message = event.nativeEvent.data;
          }}
        />
      </view>
    </view>
    <ActionButton
      color={LINE_COLOR.structure}
      title="Next page"
      testID="next-page"
      onPress={() => (page = page === 1 ? 2 : 1)}
    />
  </view>
</PackagePanel>
