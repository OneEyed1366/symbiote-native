<script lang="ts">
  import type { Component } from 'svelte';

  let {
    Target,
    register,
    initialAnimated,
    initialLabel,
    initialCapture,
  }: {
    Target: Component<Record<string, unknown>>;
    register: (handle: {
      setAnimated: (next: boolean) => void;
      setLabel: (next: string) => void;
      setCapture: (next: (node: unknown) => unknown) => void;
    }) => void;
    initialAnimated: boolean;
    initialLabel: string;
    initialCapture: (node: unknown) => unknown;
  } = $props();

  let animated = $state(initialAnimated);
  let label = $state(initialLabel);
  let capture = $state.raw(initialCapture);

  register({
    setAnimated: (next: boolean) => {
      animated = next;
    },
    setLabel: (next: string) => {
      label = next;
    },
    setCapture: (next: (node: unknown) => unknown) => {
      capture = next;
    },
  });
</script>

<Target {animated} {label} {capture} />
