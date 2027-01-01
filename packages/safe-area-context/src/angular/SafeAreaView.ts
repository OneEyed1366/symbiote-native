import { PortedElement } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, computed } from '@angular/core';
import type { Signal } from '@angular/core';
import { SymbioteHostPropsDirective } from '@symbiote-native/angular';
import type {
  Edge,
  EdgeMode,
  EdgeRecord,
  NativeSafeAreaViewProps,
} from './SafeArea.types';
import './specs/NativeSafeAreaView';
const defaultEdges: Record<Edge, EdgeMode> = {
  top: 'additive',
  left: 'additive',
  bottom: 'additive',
  right: 'additive',
};
export type SafeAreaViewProps = NativeSafeAreaViewProps;
function setupSafeAreaView(_inputs: Signal<Partial<SafeAreaViewProps>>) {
  const _bound = computed(() => {
    const { edges, ...props } = _inputs();
    return {
      edges,
      props,
    };
  });
  const edges = computed(() => _bound().edges);
  const props = computed(() => _bound().props);
  const nativeEdges = computed(() => {
    const _edges = edges();
    if (_edges == null) {
      return defaultEdges;
    }
    const edgesObj = Array.isArray(_edges)
      ? _edges.reduce<EdgeRecord>((acc, edge: Edge) => {
          acc[edge] = 'additive';
          return acc;
        }, {})
      : (_edges as EdgeRecord);
    const requiredEdges: Record<Edge, EdgeMode> = {
      top: edgesObj.top ?? 'off',
      right: edgesObj.right ?? 'off',
      bottom: edgesObj.bottom ?? 'off',
      left: edgesObj.left ?? 'off',
    };
    return requiredEdges;
  });
  return {
    nativeProps: computed(() => ({
      ...props(),
      edges: nativeEdges(),
    })),
  };
}
export
@Component({
  selector: 'SafeAreaView',
  standalone: true,
  imports: [SymbioteHostPropsDirective],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '<RNCSafeAreaView [symbioteHostProps]="scope.nativeProps()"><ng-content /></RNCSafeAreaView>',
})
class SafeAreaView extends PortedElement<
  SafeAreaViewProps,
  ReturnType<typeof setupSafeAreaView>
> {
  @Input()
  mode?: SafeAreaViewProps['mode'] = undefined;
  @Input()
  edges?: SafeAreaViewProps['edges'] = undefined;
  @Input()
  cornerAdaptation?: SafeAreaViewProps['cornerAdaptation'] = undefined;
  protected readonly setup = setupSafeAreaView;
}
