<script lang="ts">
  import type { Component } from 'svelte';
  let { Target, onHost, register }: {
    Target: Component<Record<string, unknown>>;
    onHost: (node: unknown) => void;
    register: (change: (mode: number) => void) => void;
  } = $props();
  let mode = $state(1);
  register(value => { mode = value; });
</script>
<Target {onHost}>
  {#if mode !== 0}
    <view testID="keep-a" />
  {/if}
  {#if mode === 2}
    <view testID="keep-b" />
  {/if}
</Target>
