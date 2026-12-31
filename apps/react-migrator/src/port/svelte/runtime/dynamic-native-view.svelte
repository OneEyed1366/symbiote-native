<script lang="ts">
  import type { ISymbioteNode } from '@symbiote-native/engine';
  import { captureHost, forwardAttachments, hostProps } from '@symbiote-native/svelte/native-view-bridge';
  import DrawNode from './drawn-value.svelte';
  let { view, children, ref, ...props }: {
    view: unknown;
    children?: unknown;
    ref?: unknown;
    [name: string]: unknown;
  } = $props();
  const attach = captureHost((node: ISymbioteNode | null) => {
    if (typeof ref === 'function') ref(node);
    else if (typeof ref === 'object' && ref !== null && 'current' in ref) ref.current = node;
  });
</script>
{#if typeof view === 'string'}
  <svelte:element this={view} {@attach hostProps(props)} {@attach attach} {@attach forwardAttachments(() => props)}><DrawNode value={children} /></svelte:element>
{/if}
