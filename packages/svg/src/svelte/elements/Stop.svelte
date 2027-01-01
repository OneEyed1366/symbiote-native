<script lang="ts">
  import { asChild } from '@symbiote-native/svelte/port-runtime';
  import { mergeProps } from '@symbiote-native/svelte/port-runtime';
  import type { StopProps } from './Stop';

  let { parent, ..._rest }: StopProps = $props();
  const setNativeProps = () => {
    if (parent) {
      parent.forceUpdate();
    }
  };
  export { setNativeProps };
  asChild(
    mergeProps(_rest, {
      get parent() {
        return parent;
      },
    }),
  );
</script>
