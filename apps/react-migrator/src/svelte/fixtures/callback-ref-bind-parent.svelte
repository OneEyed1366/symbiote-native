<script lang="ts">
  import type { Component } from 'svelte';
  import type { IHostInstance } from '@symbiote-native/svelte';
  import { captureHost, hostInstance } from '@symbiote-native/svelte/native-view-bridge';

  type IBoxHandle = {
    capture?: () => string;
    snap?: () => string;
    current?: IHostInstance | null;
  };

  let {
    Box,
    label,
    onBind,
    onAttach,
  }: {
    Box: Component<{ label: string }, IBoxHandle>;
    label: import('svelte/store').Readable<string>;
    onBind: (instance: IBoxHandle | undefined) => void;
    onAttach: (node: IHostInstance | null) => void;
  } = $props();

  let instance: IBoxHandle | undefined = $state(undefined);

  $effect(() => {
    onBind(instance);
  });

  const take = captureHost(host => {
    const node = hostInstance(host);
    onAttach(node ?? null);
  });
</script>

<Box bind:this={instance} label={$label} {@attach take} />
