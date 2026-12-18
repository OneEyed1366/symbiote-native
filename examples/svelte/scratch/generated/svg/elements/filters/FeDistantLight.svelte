<script lang="ts">
  import { asChild } from '../../ported-props.svelte';
  import { warnUnimplementedFilter } from '../../lib/util';
  import type { FeDistantLightProps } from './FeDistantLight';

  let _props: FeDistantLightProps = $props();
  warnUnimplementedFilter();
  asChild(_props);
</script>
