<script lang="ts">
  import { asChild } from './ported-props.svelte';
  import type { ItemProps } from './PickerIOS.ios';

  let _props: ItemProps = $props();
  asChild(_props);
</script>
