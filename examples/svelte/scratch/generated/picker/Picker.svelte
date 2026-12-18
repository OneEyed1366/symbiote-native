<script lang="ts">
import PickerAndroid from './PickerAndroid';
import PickerIOS from './PickerIOS';
import PickerMacOS from './PickerMacOS';
import PickerWindows from './PickerWindows';
import { Platform } from '@symbiote-native/svelte';
import { MODE_DIALOG, _invokePlatformRef } from './Picker';
import type { PickerProps } from './Picker';

let {
  mode = MODE_DIALOG,
  children,
  ...props
}: PickerProps & Pick<import("svelte").ComponentProps<typeof PickerIOS>, string extends keyof import("svelte").ComponentProps<typeof PickerIOS> ? never : Exclude<keyof PickerProps, "mode" | "children"> & keyof import("svelte").ComponentProps<typeof PickerIOS>> & Pick<import("svelte").ComponentProps<typeof PickerMacOS>, string extends keyof import("svelte").ComponentProps<typeof PickerMacOS> ? never : Exclude<keyof PickerProps, "mode" | "children"> & keyof import("svelte").ComponentProps<typeof PickerMacOS>> & Pick<import("svelte").ComponentProps<typeof PickerAndroid>, string extends keyof import("svelte").ComponentProps<typeof PickerAndroid> ? never : Exclude<keyof PickerProps, "mode" | "children"> & keyof import("svelte").ComponentProps<typeof PickerAndroid>> & Pick<import("svelte").ComponentProps<typeof PickerWindows>, string extends keyof import("svelte").ComponentProps<typeof PickerWindows> ? never : Exclude<keyof PickerProps, "mode" | "children"> & keyof import("svelte").ComponentProps<typeof PickerWindows>> = $props();
const pickerRef: {
  current: unknown | null;
} = {
  current: null
};
const blur = () => {
  _invokePlatformRef(pickerRef.current, "blur");
};
const focus = () => {
  _invokePlatformRef(pickerRef.current, "focus");
};
export { blur };
export { focus };
</script>

{#if Platform.OS === 'ios'}
  <PickerIOS {...props} mode={mode}>
    {@render children?.()}
  </PickerIOS>
{/if}
{#if !(Platform.OS === 'ios') && Platform.OS === 'macos'}
  <PickerMacOS {...props} mode={mode}>
    {@render children?.()}
  </PickerMacOS>
{/if}
{#if !(Platform.OS === 'ios') && !(Platform.OS === 'macos') && Platform.OS === 'android'}
  <PickerAndroid bind:this={pickerRef.current} {...props} mode={mode}>
    {@render children?.()}
  </PickerAndroid>
{/if}
{#if !(Platform.OS === 'ios') && !(Platform.OS === 'macos') && !(Platform.OS === 'android') && Platform.OS === 'windows'}
  <PickerWindows {...props} mode={mode}>
    {@render children?.()}
  </PickerWindows>
{/if}
