<script lang="ts">
  import type { Component } from 'svelte';

  type IProps = Record<string, unknown>;

  // The props live in a rune, so the component below follows what `expose` hands back
  let {
    component: Inner,
    initial,
    expose,
  }: {
    component: Component<IProps>;
    initial: IProps;
    expose: (set: (next: IProps) => void) => void;
  } = $props();

  let current = $state(initial);

  expose(next => {
    current = next;
  });
</script>

<Inner {...current} />
