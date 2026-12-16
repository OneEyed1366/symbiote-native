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
import ScreenHero from '../components/ScreenHero.vue';
import { LINE_COLOR, NAV_LINE } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';
import './package-preview.css';

const current = ref(1);
const message = ref('Waiting');
const source = computed(() => ({
  html: `<meta name="viewport" content="width=device-width"><body style="font:24px system-ui;text-align:center">Page ${current.value}<script>window.ReactNativeWebView.postMessage(document.body.firstChild.textContent)<\/script>`,
}));
function receive(event: WebViewMessageEvent) {
  message.value = event.nativeEvent.data;
}
</script>

<template>
  <scroll-view
    class="screen"
    content-container-style="scroll-content"
    contentInsetAdjustmentBehavior="automatic"
  >
    <ScreenHero
      :route="ROUTE_NAME.WebView"
      title="WebView"
      body="Compare the local page with the message it sends to the app."
    />
    <view class="log-card">
      <text class="hero-title" testID="message">{{ message }}</text>
      <view class="package-preview">
        <WebView
          :source="source"
          :originWhitelist="['*']"
          :onMessage="receive"
        />
      </view>
      <ActionButton
        :color="LINE_COLOR[NAV_LINE.Structure]"
        title="Next page"
        testID="next-page"
        :on-press="() => current++"
      />
    </view>
  </scroll-view>
</template>
