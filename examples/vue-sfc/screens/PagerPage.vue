<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';

const props = defineProps<{ number: number; total: number }>();
const emit = defineEmits<{ mountPage: [number]; removePage: [number] }>();
onMounted(() => emit('mountPage', props.number));
onUnmounted(() => emit('removePage', props.number));
</script>

<template>
  <view class="log-card pager-page" :testID="`pager-page-${number}`">
    <text class="hero-title">{{ `Page ${number} of ${total}` }}</text>
  </view>
</template>
