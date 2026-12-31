<script lang="ts">
  import type { Snippet } from 'svelte';
  import { captureHost, forwardAttachments, hostInstance, hostProps } from '@symbiote-native/svelte/native-view-bridge';

  let { render, source }: {
    render: () => { ref: unknown; props: Record<string, unknown>; children: unknown[] };
    source: object;
  } = $props();
  const content = $derived.by(render);
  const ref = $derived(content.ref);
  const isSnippet = (value: unknown): value is Snippet => typeof value === 'function';
  const attach = (target: unknown) => {
    let release: unknown;
    return captureHost(host => {
      const node = hostInstance(host) ?? null;
      if (typeof target === 'function') {
        if (!node && typeof release === 'function') release();
        else release = target(node);
      } else if (target && typeof target === 'object' && 'current' in target) {
        target.current = node;
      }
    });
  };
</script>

<text {@attach attach(ref)} {@attach forwardAttachments(() => source)} {@attach hostProps(content.props)}>
  {#each content.children as child, index (index)}
    {#if isSnippet(child)}{@render child()}{:else if child != null && typeof child !== 'boolean'}{child}{/if}
  {/each}
</text>
