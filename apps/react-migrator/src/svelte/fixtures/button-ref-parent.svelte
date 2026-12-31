<script lang="ts">
  import type { Component } from 'svelte';

  let {
    Target,
    register,
    initialRef,
    initialTestID,
    initialRippleColor,
    initialLabel,
  }: {
    Target: Component<Record<string, unknown>>;
    register: (handle: { setRef: typeof setRef; setProps: typeof setProps }) => void;
    initialRef?: unknown;
    initialTestID?: string;
    initialRippleColor?: string;
    initialLabel?: string;
  } = $props();

  let innerRef = $state.raw<unknown>(initialRef);
  register({ setRef, setProps });
  let testID = $state<string | undefined>(initialTestID);
  let rippleColor = $state<string | undefined>(initialRippleColor);
  let accessibilityLabel = $state<string | undefined>(initialLabel);

  export function setRef(next: unknown): void {
    innerRef = next;
  }
  export function setProps(next: {
    testID?: string;
    rippleColor?: string;
    accessibilityLabel?: string;
  }): void {
    if ('testID' in next) testID = next.testID;
    if ('rippleColor' in next) rippleColor = next.rippleColor;
    if ('accessibilityLabel' in next)
      accessibilityLabel = next.accessibilityLabel;
  }
</script>

<Target {innerRef} {testID} {rippleColor} {accessibilityLabel} />
