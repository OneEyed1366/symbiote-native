<script lang="ts">
  import type { Component } from 'svelte';
  import type { IHostInstance } from '@symbiote-native/svelte';
  import { captureHost, hostInstance } from '@symbiote-native/svelte/native-view-bridge';

  let {
    Box,
    onNode,
  }: {
    Box: Component<{ label: string }>;
    onNode: (node: IHostInstance | null) => void;
  } = $props();

  const take = captureHost(host => {
    const node = hostInstance(host);
    onNode(node ?? null);
  });
</script>

<Box label="hi" {@attach take} />
