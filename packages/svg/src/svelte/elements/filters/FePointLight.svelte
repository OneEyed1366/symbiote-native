<script lang="ts">
  import { asChild } from '@symbiote-native/svelte/port-runtime';
  import { warnUnimplementedFilter } from '../../../core/lib/util';
  import type { FePointLightProps } from './FePointLight';

  let _props: FePointLightProps = $props();
  warnUnimplementedFilter();
  asChild(_props);
</script>
