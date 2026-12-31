<script lang="ts">
  import type { Component } from 'svelte';

  // A caller of a kept class: children written under it, and a prop a test changes after mount
  type IKeptProps = { testID: string; name?: string };
  let {
    Kept,
    expose,
  }: {
    Kept: Component<IKeptProps>;
    expose: (rename: (next: string) => void) => void;
  } = $props();

  let name = $state('first');
  expose(next => (name = next));
</script>

<Kept testID="kept-parent" {name}>
  <view testID="kept-parent-inner"></view>
</Kept>
