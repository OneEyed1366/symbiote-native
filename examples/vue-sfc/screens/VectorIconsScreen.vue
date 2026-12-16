<script setup lang="ts">
import { ref } from 'vue';
import { createIconSet } from '../scratch/generated/icons';
import ScreenHero from '../components/ScreenHero.vue';
import ActionButton from '../components/ActionButton.vue';
import { LINE_COLOR } from '../navigation-lines';
import { ROUTE_NAME } from '../routes';

const Icon = createIconSet(
  { star: 9_733, heart: 9_829 },
  'Helvetica',
  'Helvetica.ttf',
);
const heart = ref(false);
</script>

<template>
  <scroll-view
    class="screen"
    content-container-style="scroll-content"
    contentInsetAdjustmentBehavior="automatic"
  >
    <ScreenHero
      :route="ROUTE_NAME.VectorIcons"
      title="Vector Icons"
      body="Switch between a small star and a large heart."
    />
    <view class="log-card">
      <Icon
        testID="glyph"
        :name="heart ? 'heart' : 'star'"
        :size="heart ? 84 : 56"
        :color="heart ? LINE_COLOR.routing : LINE_COLOR.styling"
      />
      <ActionButton
        :color="LINE_COLOR.styling"
        title="Switch icon"
        testID="swap-icon"
        :on-press="() => (heart = !heart)"
      />
    </view>
  </scroll-view>
</template>
