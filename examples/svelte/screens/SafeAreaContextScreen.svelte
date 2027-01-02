<script lang="ts">
  import {
    SafeAreaProvider,
    initialWindowMetrics,
  } from '@symbiote-native/safe-area-context/svelte';
  import SafeAreaReadings from './SafeAreaReadings.svelte';
</script>

<SafeAreaProvider initialMetrics={initialWindowMetrics} style={{ flex: 1 }}>
  <SafeAreaReadings />
</SafeAreaProvider>
