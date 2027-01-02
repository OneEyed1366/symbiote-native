<script lang="ts">
  import { asChild } from '@symbiote-native/svelte/port-runtime';
  import type { PickerItemProps } from './Picker';

  let _props: PickerItemProps = $props();
  asChild(_props, true);
</script>
