<script lang="ts">
  import { asChild } from '../../ported-props.svelte';
  import { warnUnimplementedFilter } from '../../../core/lib/util';
  import type { FeSpotLightProps } from './FeSpotLight';

  let _props: FeSpotLightProps = $props();
  warnUnimplementedFilter();
  asChild(_props);
</script>
