import { NativeView } from './native-view';
import { createMemo, splitProps } from 'solid-js';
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
export const SafeAreaView = (_props: SafeAreaViewProps) => {
  const [, props] = splitProps(_props, ["edges"]);
  const nativeEdges = createMemo(() => {
    if (_props.edges == null) {
      return defaultEdges;
    }
    const edgesObj = Array.isArray(_props.edges) ? _props.edges.reduce<EdgeRecord>((acc, edge: Edge) => {
      acc[edge] = 'additive';
      return acc;
    }, {}) : _props.edges as EdgeRecord;
    const requiredEdges: Record<Edge, EdgeMode> = {
      top: edgesObj.top ?? 'off',
      right: edgesObj.right ?? 'off',
      bottom: edgesObj.bottom ?? 'off',
      left: edgesObj.left ?? 'off'
    };
    return requiredEdges;
  });
  return <NativeView view={NativeSafeAreaView} {...props} edges={nativeEdges()} />;
};
