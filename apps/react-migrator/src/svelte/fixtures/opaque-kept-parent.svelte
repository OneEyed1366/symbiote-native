<script lang="ts">
  import type { Component } from 'svelte';
  let { Target, onHost, onChild, register }: {
    Target: Component<Record<string, unknown>>;
    onHost: (node: unknown) => void;
    onChild: (node: unknown) => void;
    register: (change: (value: number) => void) => void;
  } = $props();
  let current = $state(1);
  register(value => { current = value; });
</script>
<Target {onHost} ref={onHost}>
  {#key current}
    <view p={{ testID: `opaque-${current}` }} {@attach (node) => {
      onChild(node);
      return () => onChild(null);
    }} />
  {/key}
</Target>
