<script lang="ts">
import { registerComponent } from '@symbiote-native/engine';

registerComponent('LottieAnimationView', {
  events: ['Finish', 'Loaded', 'Failure'].map(name => ({
    raw: `topAnimation${name}`,
    listener: `animation${name}`,
    direct: false,
  })),
});
</script>

<script setup lang="ts">
import { ref, shallowRef } from 'vue';
import Lottie from '../scratch/generated/lottie';
import type { ILottieViewHandle } from '../scratch/generated/lottie/LottieView';
import ActionButton from '../components/ActionButton.vue';
import ScreenHero from '../components/ScreenHero.vue';
import { LINE_COLOR, NAV_LINE } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';
import './package-preview.css';

const accent = LINE_COLOR[NAV_LINE.Presentation];
const player = shallowRef<ILottieViewHandle>();
const plays = ref(0);
const animation = {
  v: '5.7.4',
  fr: 30,
  ip: 0,
  op: 30,
  w: 240,
  h: 80,
  assets: [],
  layers: [
    {
      ty: 1,
      ind: 1,
      nm: 'Tile',
      sw: 36,
      sh: 36,
      sc: accent,
      ip: 0,
      op: 30,
      st: 0,
      sr: 1,
      ks: {
        o: { a: 0, k: 100 },
        a: { a: 0, k: [18, 18, 0] },
        s: { a: 0, k: [100, 100, 100] },
        r: { a: 0, k: 45 },
        p: {
          a: 1,
          k: [
            {
              t: 0,
              s: [30, 40, 0],
              e: [210, 40, 0],
              i: { x: [0.6], y: [1] },
              o: { x: [0.4], y: [0] },
            },
            { t: 29, s: [210, 40, 0] },
          ],
        },
      },
    },
  ],
};
function finish(cancelled: boolean) {
  if (!cancelled) plays.value++;
}
</script>

<template>
  <scroll-view
    class="screen"
    content-container-style="scroll-content"
    contentInsetAdjustmentBehavior="automatic"
  >
    <ScreenHero
      :route="ROUTE_NAME.Lottie"
      title="Lottie"
      body="Replay the slide. Each completed pass adds one."
    />
    <view class="log-card">
      <text class="hero-title" testID="plays">Finished {{ plays }}</text>
      <Lottie
        ref="player"
        class="package-preview"
        :source="animation"
        :autoPlay="true"
        :loop="false"
        :onAnimationFinish="finish"
      />
      <ActionButton
        :color="accent"
        title="Replay"
        testID="replay"
        :on-press="() => player?.play()"
      />
    </view>
  </scroll-view>
</template>
