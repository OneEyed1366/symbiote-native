<script lang="ts">
  import { asChild } from './ported-props.svelte';
  import type { PickerItemProps } from './Picker';

  let _props: PickerItemProps = $props();
  asChild(_props, true);
</script>
