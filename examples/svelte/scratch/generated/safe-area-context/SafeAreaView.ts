import type { Edge, EdgeMode, NativeSafeAreaViewProps } from './SafeArea.types';
export const defaultEdges: Record<Edge, EdgeMode> = {
  top: 'additive',
  left: 'additive',
  bottom: 'additive',
  right: 'additive',
};
export type SafeAreaViewProps = NativeSafeAreaViewProps;
export { default as SafeAreaView } from './SafeAreaView.svelte';
