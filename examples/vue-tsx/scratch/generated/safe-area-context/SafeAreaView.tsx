import { computed, defineComponent, h } from '@vue/runtime-core';
import type { Edge, EdgeMode, EdgeRecord, NativeSafeAreaViewProps } from './SafeArea.types';
import './specs/NativeSafeAreaView';
const NativeSafeAreaView = "RNCSafeAreaView";
const defaultEdges: Record<Edge, EdgeMode> = {
  top: 'additive',
  left: 'additive',
  bottom: 'additive',
  right: 'additive'
};
export type SafeAreaViewProps = NativeSafeAreaViewProps;
export const SafeAreaView = defineComponent((props, {
  slots
}) => {
  const nativeEdges = computed(() => {
    if (props.edges == null) {
      return defaultEdges;
    }
    const edgesObj = Array.isArray(props.edges) ? props.edges.reduce<EdgeRecord>((acc, edge: Edge) => {
      acc[edge] = 'additive';
      return acc;
    }, {}) : props.edges as EdgeRecord;
    const requiredEdges: Record<Edge, EdgeMode> = {
      top: edgesObj.top ?? 'off',
      right: edgesObj.right ?? 'off',
      bottom: edgesObj.bottom ?? 'off',
      left: edgesObj.left ?? 'off'
    };
    return requiredEdges;
  });
  return () => h(NativeSafeAreaView, {
    edges: nativeEdges.value
  }, [slots.default?.()]);
}, {
  name: "SafeAreaView",
  props: ["edges"]
});
