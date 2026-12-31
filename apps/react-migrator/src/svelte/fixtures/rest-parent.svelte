<script lang="ts">
  import type { Component } from 'svelte';
  import type { Attachment } from 'svelte/attachments';

  // A caller of a ported component, whose rest props a test replaces after mount
  type IRest = Record<string, unknown>;
  let {
    Child,
    onHost,
    expose,
    hasContent = false,
  }: {
    Child: Component<IRest>;
    onHost: Attachment;
    expose: (replace: (next: IRest) => void) => void;
    hasContent?: boolean;
  } = $props();

  let rest = $state.raw<IRest>({ style: { opacity: 0.5 } });
  expose(next => (rest = next));
</script>

{#if hasContent}
  <Child label="hi">inner words</Child>
{:else}
  <Child label="hi" {...rest} {@attach onHost} />
{/if}
