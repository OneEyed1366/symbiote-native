<script setup lang="ts">
import { styles } from './UnimplementedView';

const {
  style
} = defineProps(["style"]);

</script>

<template>
  <view :style="[styles.unimplementedView, style]">
    <slot />
  </view>
</template>
