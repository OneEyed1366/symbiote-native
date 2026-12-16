<script setup lang="ts">
import { ref } from 'vue';
import { Svg, Circle } from '../scratch/generated/svg';
import ScreenHero from '../components/ScreenHero.vue';
import { LINE_COLOR, NAV_LINE } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

const taps = ref(0);
</script>

<template>
  <scroll-view
    class="screen"
    content-container-style="scroll-content"
    contentInsetAdjustmentBehavior="automatic"
  >
    <ScreenHero
      :route="ROUTE_NAME.Svg"
      title="SVG"
      body="Tap inside the circle to switch its fill."
    />
    <view class="log-card">
      <text class="hero-title" testID="presses">Taps {{ taps }}</text>
      <Svg :width="160" :height="160" testID="drawing">
        <Circle
          :cx="80"
          :cy="80"
          :r="68"
          :fill="
            LINE_COLOR[taps % 2 ? NAV_LINE.Presentation : NAV_LINE.Styling]
          "
          :onPress="() => taps++"
        />
      </Svg>
    </view>
  </scroll-view>
</template>
