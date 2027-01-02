<script lang="ts">
import type { Snippet } from 'svelte';
import { hostProps } from '@symbiote-native/svelte/native-view-bridge';
import '../fabric/DefsNativeComponent';

let {
  children
}: {} & {
  children?: Snippet;
} = $props();

</script>

<svelte:element this={'RNSVGDefs'} {@attach hostProps({})}>
  {@render children?.()}
</svelte:element>
