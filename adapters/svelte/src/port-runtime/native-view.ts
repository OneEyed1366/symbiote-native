import type { Component, ComponentInternals } from 'svelte';
import DynamicNativeView from './dynamic-native-view.svelte';
import { DrawNode } from './draw-node';
import { drawData, isDrawnElement, isScrollHost } from '@symbiote-native/engine/port-runtime';

function renderNativeView<Props extends object>(
  base: Component<Props> | string,
  internals: ComponentInternals,
  props: Props,
): void {
  if (typeof base === 'function') {
    base(internals, props);
    return;
  }
  DrawNode(internals, {
    get value() {
      const entries = Reflect.ownKeys(props).map(
        (key): [PropertyKey, unknown] => [key, Reflect.get(props, key)],
      );
      const attributes = Object.fromEntries(entries);
      const refresh = attributes.refreshControl;
      if (isScrollHost(base) && isDrawnElement(refresh)) {
        delete attributes.refreshControl;
        return drawData({
          type: base,
          props: attributes,
          children: [refresh, attributes.children],
        });
      }
      return drawData({ type: base, props: attributes });
    },
  });
}

export const NativeView = Object.assign(renderNativeView, {
  Dynamic: DynamicNativeView,
});
