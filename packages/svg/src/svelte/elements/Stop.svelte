<script lang="ts">
  import { asChild } from '../ported-props.svelte';
  import { mergeProps } from '../merge-props';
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
