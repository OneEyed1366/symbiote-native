<script lang="ts">
import { forwardAttachments, hostProps } from '@symbiote-native/svelte/native-view-bridge';
import './specs/NativeSafeAreaView';
import { defaultEdges } from './SafeAreaView';
import type { Edge } from './SafeArea.types';
import type { EdgeMode } from './SafeArea.types';
import type { EdgeRecord } from './SafeArea.types';
import type { SafeAreaViewProps } from './SafeAreaView';

let {
  edges,
  children,
  ...props
}: SafeAreaViewProps & {
  children?: import("svelte").Snippet;
} = $props();
const nativeEdges = $derived.by(() => {
  if (edges == null) {
    return defaultEdges;
  }
  const edgesObj = Array.isArray(edges) ? edges.reduce((acc, edge: Edge) => {
    acc[edge] = 'additive';
    return acc;
  }, {}) : edges as EdgeRecord;
  const requiredEdges: Record<Edge, EdgeMode> = {
    top: edgesObj.top ?? 'off',
    right: edgesObj.right ?? 'off',
    bottom: edgesObj.bottom ?? 'off',
    left: edgesObj.left ?? 'off'
  };
  return requiredEdges;
});
</script>

<svelte:element this={'RNCSafeAreaView'} {@attach hostProps({
  ...props,
  edges: nativeEdges
})} {@attach forwardAttachments(() => props)}>
  {@render children?.()}
</svelte:element>
