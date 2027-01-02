<script setup lang="ts">
defineProps<{
  eyebrow: string;
  title: string;
  pillText: string;
  pillColor?: string;
  pillTestID?: string;
}>();
</script>

<template>
  <view class="pkg-card-header">
    <view class="pkg-card-header-copy">
      <text class="pkg-eyebrow">
        {{ eyebrow }}
      </text>
      <text class="pkg-card-title">
        {{ title }}
      </text>
    </view>
    <view class="pkg-pill">
      <text
        class="pkg-pill-text"
        :style="pillColor ? { color: pillColor } : undefined"
        :testID="pillTestID"
      >
        {{ pillText }}
      </text>
    </view>
  </view>
</template>
