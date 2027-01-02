<script lang="ts">
  import { asChild } from '@symbiote-native/svelte/port-runtime';
  import { runEffect } from '@symbiote-native/svelte/port-runtime';
  import { Platform } from '@symbiote-native/svelte';
  import type { BaseProps } from '../core/types';

  let _props: BaseProps = $props();
  runEffect(() => {
    console.warn(`DateTimePicker is not supported on: ${Platform.OS}`);
  }, []);
  asChild(_props);
</script>
