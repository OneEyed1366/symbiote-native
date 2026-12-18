<script lang="ts">
import { registerComponent } from '@symbiote-native/engine';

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
</script>

<script setup lang="ts">
import { computed, ref } from 'vue';
import WebView from '../scratch/generated/webview';
import type { WebViewMessageEvent } from '../scratch/generated/webview/WebViewTypes';
import ActionButton from '../components/ActionButton.vue';
import PackagePanel from './PackagePanel.vue';
import PackageCardHeader from './PackageCardHeader.vue';
import { LINE_COLOR, NAV_LINE } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

const current = ref(1);
const message = ref('Waiting');
const surface = { backgroundColor: '#09131f' };
function buildLocalPage(number: number) {
  const label = `Page ${number}`;
  return {
    html: `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box;margin:0}html,body{width:100%;height:100%;background:#09131f;color:#fff;font:600 18px -apple-system,system-ui,sans-serif}body{display:flex;align-items:center;justify-content:center}.chip{background:#13243a;border:1px solid #4fd1a5;border-radius:12px;padding:12px 20px;color:#4fd1a5;letter-spacing:.02em}</style></head><body><div class="chip">${label}</div><script>window.ReactNativeWebView.postMessage(${JSON.stringify(label)})\x3c/script></body></html>`,
  };
}

const source = computed(() => buildLocalPage(current.value));
function receive(event: WebViewMessageEvent) {
  message.value = event.nativeEvent.data;
}
</script>
<template>
  <PackagePanel
    :route="ROUTE_NAME.WebView"
    title="WebView"
    body="Load a styled local document and verify the postMessage payload it sends back."
  >
    <PackageCardHeader
      eyebrow="BRIDGE CHANNEL"
      title="postMessage roundtrip"
      pill-text="LOCAL HTML"
      :pill-color="LINE_COLOR[NAV_LINE.Structure]"
    />
    <view class="pkg-metric-tile">
      <text class="pkg-eyebrow">
        RECEIVED PAYLOAD
      </text>
      <text
        class="pkg-metric-value"
        testID="message"
      >
        {{ message }}
      </text>
    </view>
    <view class="pkg-stage-flush">
      <view class="pkg-browser-bar">
        <view class="pkg-browser-dot" />
        <text class="pkg-browser-url">
          about:srcdoc · page-{{ current }}
        </text>
      </view>
      <view class="pkg-webview-frame">
        <WebView
          :style="surface"
          :containerStyle="surface"
          :source="source"
          :originWhitelist="['*']"
          :onMessage="receive"
        />
      </view>
    </view>
    <ActionButton
      :color="LINE_COLOR[NAV_LINE.Structure]"
      title="Next page"
      testID="next-page"
      :on-press="() => current++"
    />
  </PackagePanel>
</template>
