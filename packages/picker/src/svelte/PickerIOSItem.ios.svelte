<script lang="ts">
  import { asChild } from '@symbiote-native/svelte/port-runtime';
  import type { ItemProps } from './PickerIOS.ios';

  let _props: ItemProps = $props();
  asChild(_props);
</script>
