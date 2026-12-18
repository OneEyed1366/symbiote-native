<script setup lang="ts">
import { h } from 'vue';
import {
  SafeAreaConsumer,
  initialWindowMetrics,
  useSafeAreaFrame,
  useSafeAreaInsets,
  withSafeAreaInsets,
  type EdgeInsets,
  type Metrics,
  type Rect,
} from '../scratch/generated/safe-area-context';
import PackageCardHeader from './PackageCardHeader.vue';
defineProps<{ count: number; latest?: Metrics }>();
function formatInsets(value: EdgeInsets) {
  return `↑ ${value.top}  → ${value.right}  ↓ ${value.bottom}  ← ${value.left}`;
}
function formatFrame(value: Rect) {
  return `${value.x}, ${value.y} · ${value.width} × ${value.height}`;
}
function formatMetrics({ insets, frame }: Metrics) {
  return `${formatInsets(insets)}\n${formatFrame(frame)}`;
}
const frame = useSafeAreaFrame();
const insets = useSafeAreaInsets();
const vertical = useSafeAreaInsets({ cornerAdaptation: 'vertical' });
const HocInsetsReadout = withSafeAreaInsets((props: { insets: EdgeInsets }) =>
  h(
    'text',
    { testID: 'safe-area-hoc-value', class: 'pkg-kv-value' },
    formatInsets(props.insets),
  ),
);
const initial = initialWindowMetrics
  ? formatMetrics(initialWindowMetrics)
  : 'Native initial metrics unavailable';
</script>

<template>
  <view class="pkg-card">
    <PackageCardHeader
      eyebrow="LIVE TELEMETRY"
      title="Hooks &amp; context"
      :pill-text="frame.width > frame.height ? 'Landscape' : 'Portrait'"
      pillTestID="orientation"
    />
    <text class="pkg-card-note">
      Every row reads the nearest SafeAreaProvider through a different API.
    </text>
    <view class="pkg-kv-list">
      <view class="pkg-kv-row">
        <text class="pkg-eyebrow">
          useSafeAreaInsets
        </text>
        <text
          testID="safe-area-insets-value"
          class="pkg-kv-value"
        >
          {{ formatInsets(insets) }}
        </text>
      </view>
      <view class="pkg-kv-row">
        <text class="pkg-eyebrow">
          VERTICAL CORNER ADAPTATION
        </text>
        <text
          testID="safe-area-vertical-value"
          class="pkg-kv-value"
        >
          {{ formatInsets(vertical) }}
        </text>
      </view>
      <view class="pkg-kv-row">
        <text class="pkg-eyebrow">
          useSafeAreaFrame
        </text>
        <text
          testID="safe-area-frame-value"
          class="pkg-kv-value"
        >
          {{ formatFrame(frame) }}
        </text>
      </view>
      <view class="pkg-kv-row">
        <text class="pkg-eyebrow">
          SafeAreaConsumer
        </text>
        <SafeAreaConsumer v-slot="value">
          <text
            testID="safe-area-consumer-value"
            class="pkg-kv-value"
          >
            {{ value ? formatInsets(value) : 'No provider value' }}
          </text>
        </SafeAreaConsumer>
      </view>
      <view class="pkg-kv-row-last">
        <text class="pkg-eyebrow">
          withSafeAreaInsets
        </text>
        <HocInsetsReadout />
      </view>
    </view>
  </view>
  <view class="pkg-card">
    <view class="pkg-card-header-copy">
      <text class="pkg-eyebrow">
        BOOTSTRAP
      </text>
      <text class="pkg-card-title">
        Initial window metrics
      </text>
    </view>
    <text class="pkg-card-note">
      Passed synchronously to SafeAreaProvider so the first frame lays out
      without waiting for a native event.
    </text>
    <view class="pkg-kv-list">
      <view class="pkg-kv-row-last">
        <text class="pkg-eyebrow">
          INSETS &amp; FRAME
        </text>
        <text
          testID="safe-area-initial-metrics"
          class="pkg-kv-value"
        >
          {{ initial }}
        </text>
      </view>
    </view>
  </view>
  <view class="pkg-card">
    <PackageCardHeader
      eyebrow="ORIENTATION EVENTS"
      title="SafeAreaListener"
      :pill-text="`${count} native updates`"
      pillTestID="safe-area-listener-count"
    />
    <text class="pkg-card-note">
      Rotate the device or resize the simulator to emit a new native reading.
    </text>
    <view class="pkg-kv-list">
      <view class="pkg-kv-row-last">
        <text class="pkg-eyebrow">
          LATEST EVENT
        </text>
        <text
          testID="safe-area-latest-event"
          class="pkg-kv-value"
        >
          {{
            latest
              ? formatMetrics(latest)
              : 'Waiting for the first native event'
          }}
        </text>
      </view>
    </view>
  </view>
</template>
