<script lang="ts">
  import type { Component } from 'svelte';
  import type { IHostInstance } from '@symbiote-native/svelte';
  import {
    captureHost,
    hostInstance,
  } from '@symbiote-native/svelte/native-view-bridge';

  type ITargetHandler = (node: IHostInstance | null) => void;
  type IControls = {
    setPress: (next: (() => void) | undefined) => void;
    setLongPress: (next: (() => void) | undefined) => void;
    setTarget: (next: ITargetHandler) => void;
  };

  let {
    Target,
    register,
    initialTarget,
    onSeen,
  }: {
    Target: Component<{
      onPress?: () => void;
      onLongPress?: () => void;
      onSeen?: (node: unknown) => void;
      children?: import('svelte').Snippet;
    }>;
    register: (controls: IControls) => void;
    initialTarget: ITargetHandler;
    onSeen: (node: unknown) => void;
  } = $props();

  let onPress = $state<(() => void) | undefined>(undefined);
  let onLongPress = $state<(() => void) | undefined>(undefined);
  let target = $state<ITargetHandler>(initialTarget);

  register({
    setPress: next => {
      onPress = next;
    },
    setLongPress: next => {
      onLongPress = next;
    },
    setTarget: next => {
      target = next;
    },
  });

  const take = $derived(
    captureHost(host => {
      const handler = target;
      const node = hostInstance(host);
      handler(node ?? null);
    }),
  );
</script>

<Target {onPress} {onLongPress} {onSeen} {@attach take}>hi</Target>
