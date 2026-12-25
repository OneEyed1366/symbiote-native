<script lang="ts" module>
  export type IAnimatedViewProps = {
    style?: unknown;
    children?: Snippet;
    [name: string]: unknown;
  };
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children, ...bag }: IAnimatedViewProps = $props();
</script>

<view p={bag}>
  {@render children?.()}
</view>
