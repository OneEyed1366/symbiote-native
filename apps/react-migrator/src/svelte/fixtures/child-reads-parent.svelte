<script lang="ts">
  import type { Component } from 'svelte';

  type IGradientProps = { testID: string };
  type IMarkProps = { stepOffset?: number };
  let {
    Gradient,
    Mark,
    expose,
  }: {
    Gradient: Component<IGradientProps>;
    Mark: Component<IMarkProps>;
    expose: (controls: { setFirst: (next: number) => void; setHasSecond: (next: boolean) => void }) => void;
  } = $props();

  let first = $state(1);
  let hasSecond = $state(true);
  expose({
    setFirst: next => {
      first = next;
    },
    setHasSecond: next => {
      hasSecond = next;
    },
  });
</script>

<Gradient testID="gradient">
  <Mark stepOffset={first} />
  {#if hasSecond}
    <Mark stepOffset={2} />
  {/if}
  <Mark />
</Gradient>
