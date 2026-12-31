<!-- `Context.Consumer`: the render-prop child is a `children` snippet, rendered with the value -->
<script lang="ts" generics="TValue">
  import type { Snippet } from 'svelte';

  let { value, children }: { value: TValue; children?: Snippet<[TValue]> } = $props();
</script>

{@render children?.(value)}
