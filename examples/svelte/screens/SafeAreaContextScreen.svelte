<script lang="ts">
  import {
    SafeAreaProvider,
    initialWindowMetrics,
  } from '../scratch/generated/safe-area-context';
  import SafeAreaReadings from './SafeAreaReadings.svelte';
</script>

<SafeAreaProvider initialMetrics={initialWindowMetrics} style={{ flex: 1 }}>
  <SafeAreaReadings />
</SafeAreaProvider>
