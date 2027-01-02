<script lang="ts">
  import { asChild } from '@symbiote-native/svelte/port-runtime';
  import { warnUnimplementedFilter } from '../../../core/lib/util';
  import type { FeDistantLightProps } from './FeDistantLight';

  let _props: FeDistantLightProps = $props();
  warnUnimplementedFilter();
  asChild(_props);
</script>
