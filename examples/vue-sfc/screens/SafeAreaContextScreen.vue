<script setup lang="ts">
import {
  SafeAreaProvider,
  initialWindowMetrics,
} from '../scratch/generated/safe-area-context';
import SafeAreaReadings from './SafeAreaReadings.vue';
</script>

<template>
  <SafeAreaProvider
    :initialMetrics="initialWindowMetrics"
    class="flex1"
  >
    <SafeAreaReadings />
  </SafeAreaProvider>
</template>
