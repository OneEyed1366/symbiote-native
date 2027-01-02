<script lang="ts">
  import type { Component } from 'svelte';
  import type { IHostInstance } from '@symbiote-native/svelte';
  import {
    captureHost,
    hostInstance,
  } from '@symbiote-native/svelte/native-view-bridge';

  type ITargetHandler = (node: IHostInstance | null) => void;
  type IControls = {
    setSwap: (next: number) => void;
    setTestID: (next: string) => void;
  };

  let {
    Target,
    register,
    onAttach,
    onSeen,
    initialTestID = 'chat-scroll',
  }: {
    Target: Component<{
      swap?: number;
      testID?: string;
      onSeen?: (node: unknown) => void;
      children?: import('svelte').Snippet;
    }>;
    register: (controls: IControls) => void;
    onAttach: ITargetHandler;
    onSeen: (node: unknown) => void;
    initialTestID?: string;
  } = $props();

  let swap = $state(0);
  let testID = $state(initialTestID);

  register({
    setSwap: next => {
      swap = next;
    },
    setTestID: next => {
      testID = next;
    },
  });

  const take = $derived(
    captureHost(host => {
      const node = hostInstance(host);
      onAttach(node ?? null);
    }),
  );
</script>

<Target {swap} {testID} {onSeen} {@attach take}>chat</Target>
