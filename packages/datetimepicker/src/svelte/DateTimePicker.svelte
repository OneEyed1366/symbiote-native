<script lang="ts">
  import { asChild } from './ported-props.svelte';
  import { runEffect } from './effect.svelte';
  import { Platform } from '@symbiote-native/svelte';
  import type { BaseProps } from '../core/types';

  let _props: BaseProps = $props();
  runEffect(() => {
    console.warn(`DateTimePicker is not supported on: ${Platform.OS}`);
  }, []);
  asChild(_props);
</script>
