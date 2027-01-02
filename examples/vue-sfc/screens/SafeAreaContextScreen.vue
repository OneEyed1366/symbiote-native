<script setup lang="ts">
import {
  SafeAreaProvider,
  initialWindowMetrics,
} from '@symbiote-native/safe-area-context/vue';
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
