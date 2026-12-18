<script setup lang="ts">
import { computed, ref } from 'vue';
import { Svg, Circle, Line } from '../scratch/generated/svg';
import PackagePanel from './PackagePanel.vue';
import PackageCardHeader from './PackageCardHeader.vue';
import { LINE_COLOR, NAV_LINE } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

const taps = ref(0);
const ACCENT = LINE_COLOR[NAV_LINE.Presentation];
const HIGHLIGHT = LINE_COLOR[NAV_LINE.Styling];
const GRID_STROKE = '#1a2f4a';

const isAlt = computed(() => taps.value % 2 === 1);
const fill = computed(() => (isAlt.value ? ACCENT : HIGHLIGHT));
const ring = computed(() => (isAlt.value ? HIGHLIGHT : ACCENT));
function onTap() {
  taps.value++;
}
</script>
<template>
  <PackagePanel
    :route="ROUTE_NAME.Svg"
    title="SVG"
    body="Tap the target to toggle its vector fill and inner ring."
  >
    <PackageCardHeader
      eyebrow="INTERACTIVE CANVAS"
      title="Vector target"
      :pill-text="`Taps ${taps}`"
      :pill-color="fill"
      pillTestID="presses"
    />
    <view class="pkg-svg-stage">
      <Svg
        :width="200"
        :height="200"
        viewBox="0 0 200 200"
        testID="drawing"
      >
        <Circle
          :cx="100"
          :cy="100"
          :r="92"
          fill="none"
          stroke="#1e3552"
          :strokeWidth="1.5"
          strokeDasharray="6 6"
        />
        <Line
          :x1="100"
          :y1="8"
          :x2="100"
          :y2="192"
          :stroke="GRID_STROKE"
        />
        <Line
          :x1="8"
          :y1="100"
          :x2="192"
          :y2="100"
          :stroke="GRID_STROKE"
        />
        <Circle
          :cx="100"
          :cy="100"
          :r="68"
          :fill="fill"
          :onPress="onTap"
        />
        <Circle
          :cx="100"
          :cy="100"
          :r="42"
          fill="none"
          stroke="#0b1622"
          :strokeWidth="3"
          :strokeOpacity="0.35"
          :onPress="onTap"
        />
        <Circle
          :cx="100"
          :cy="100"
          :r="14"
          :fill="ring"
          :onPress="onTap"
        />
      </Svg>
    </view>
    <view class="pkg-swatch-row">
      <view
        class="pkg-swatch-dot"
        :style="{ backgroundColor: fill }"
      />
      <text class="pkg-card-note">
        Active fill {{ fill }}
      </text>
    </view>
  </PackagePanel>
</template>
