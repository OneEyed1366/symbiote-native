<script lang="ts">
  import { asChild } from '../../ported-props.svelte';
  import { warnUnimplementedFilter } from '../../../core/lib/util';
  import type { FeDistantLightProps } from './FeDistantLight';

  let _props: FeDistantLightProps = $props();
  warnUnimplementedFilter();
  asChild(_props);
</script>
