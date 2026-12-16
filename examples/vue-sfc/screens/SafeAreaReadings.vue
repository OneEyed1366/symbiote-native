<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  SafeAreaView,
  useSafeAreaFrame,
  useSafeAreaInsets,
} from '../scratch/generated/safe-area-context';
import ActionButton from '../components/ActionButton.vue';
import ScreenHero from '../components/ScreenHero.vue';
import { LINE_COLOR } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

const frame = useSafeAreaFrame();
const insets = useSafeAreaInsets();
const outside = ref(false);
const mode = computed(() => (outside.value ? 'margin' : 'padding'));
function toggle() {
  outside.value = !outside.value;
}
</script>

<template>
  <scroll-view
    class="screen"
    content-container-style="scroll-content"
    contentInsetAdjustmentBehavior="automatic"
  >
    <ScreenHero
      :route="ROUTE_NAME.SafeAreaContext"
      title="Safe Area Context"
      body="Rotate the device to see the frame and edge insets change."
    />
    <view class="log-card">
      <text class="hero-title" testID="orientation">{{
        frame.width > frame.height ? 'Landscape' : 'Portrait'
      }}</text>
      <text class="info-text">{{ frame.width }} × {{ frame.height }}</text>
      <text class="info-text"
        >Top {{ insets.top }} · Bottom {{ insets.bottom }}</text
      >
      <text class="info-text"
        >Left {{ insets.left }} · Right {{ insets.right }}</text
      >
      <SafeAreaView :mode="mode" :edges="['left', 'right']" class="log-card">
        <text class="section-label">Horizontal edges</text>
        <text class="info-text" testID="inset-mode">{{ mode }}</text>
      </SafeAreaView>
      <ActionButton
        :color="LINE_COLOR.structure"
        title="Switch inset mode"
        testID="toggle-mode"
        :on-press="toggle"
      />
    </view>
  </scroll-view>
</template>
