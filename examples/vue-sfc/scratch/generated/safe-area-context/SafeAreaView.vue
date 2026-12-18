<script setup lang="ts">
import { computed } from 'vue';
import './specs/NativeSafeAreaView';
import { defaultEdges } from './SafeAreaView';
import type { Edge } from './SafeArea.types';
import type { EdgeMode } from './SafeArea.types';
import type { EdgeRecord } from './SafeArea.types';
import type { SafeAreaViewProps } from './SafeAreaView';

const {
  edges = undefined
} = defineProps<{
  edges?: SafeAreaViewProps["edges"];
}>();
const nativeEdges = computed(() => {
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
const _nativeView2 = "RNCSafeAreaView";
</script>

<template>
  <component :is="_nativeView2" :edges="nativeEdges">
    <slot />
  </component>
</template>
