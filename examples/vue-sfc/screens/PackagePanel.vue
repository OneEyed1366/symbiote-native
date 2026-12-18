<script setup lang="ts">
import ScreenHero from '../components/ScreenHero.vue';
import type { ITourRouteName } from '../navigation-lines';

defineProps<{
  route: ITourRouteName;
  title: string;
  body: string;
}>();
</script>

<template>
  <scroll-view
    class="screen"
    content-container-style="scroll-content"
    contentInsetAdjustmentBehavior="automatic"
  >
    <ScreenHero
      :route="route"
      :title="title"
      :body="body"
    />
    <slot name="preview" />
    <view class="pkg-card">
      <slot />
    </view>
    <slot name="details" />
  </scroll-view>
</template>
