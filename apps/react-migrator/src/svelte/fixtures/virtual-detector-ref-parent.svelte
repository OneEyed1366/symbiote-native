<script lang="ts">
  import type { Component } from 'svelte';
  import type { Snippet } from 'svelte';

  let {
    Target,
    register,
    initialLabel,
    onTag,
    child,
  }: {
    Target: Component<Record<string, unknown>>;
    register: (handle: {
      setLabel: (next: string) => void;
      setMounted: (next: boolean) => void;
    }) => void;
    initialLabel: string;
    onTag: (tag: number, node: unknown) => void;
    child?: Snippet;
  } = $props();

  let label = $state(initialLabel);
  let mounted = $state(true);

  register({
    setLabel: (next: string) => {
      label = next;
    },
    setMounted: (next: boolean) => {
      mounted = next;
    },
  });
</script>

{#if mounted}
  <Target {label} {onTag}>
    {@render child?.()}
  </Target>
{/if}
