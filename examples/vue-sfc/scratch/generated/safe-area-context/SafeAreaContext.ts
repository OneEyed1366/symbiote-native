import { createContextBridge } from './context-bridge';
import { computed, defineComponent, h } from '@vue/runtime-core';
import type { Component, ComputedRef } from '@vue/runtime-core';
import { StyleSheet } from '@symbiote-native/vue';
import type { IViewProps as ViewProps } from '@symbiote-native/vue';
import type {
  CornerAdaptation,
  CornerAdaptedInsets,
  EdgeInsets,
  Metrics,
  Rect,
} from './SafeArea.types';
export const SafeAreaInsetsContext = createContextBridge<EdgeInsets | null>(
  'SafeAreaInsetsContext',
  null,
);
export const SafeAreaFrameContext = createContextBridge<Rect | null>(
  'SafeAreaFrameContext',
  null,
);
export const SafeAreaCornerAdaptedInsetsContext =
  createContextBridge<CornerAdaptedInsets | null>(
    'SafeAreaCornerAdaptedInsetsContext',
    null,
  );
export interface SafeAreaProviderProps extends ViewProps {
  initialMetrics?: Metrics | null;
  initialSafeAreaInsets?: EdgeInsets | null;
}
export interface SafeAreaListenerProps extends ViewProps {
  onChange: (data: { insets: EdgeInsets; frame: Rect }) => void;
}
export function pickInsets(
  curInsets: EdgeInsets | null,
  nextInsets: EdgeInsets,
): EdgeInsets {
  if (
    !curInsets ||
    nextInsets.bottom !== curInsets.bottom ||
    nextInsets.left !== curInsets.left ||
    nextInsets.right !== curInsets.right ||
    nextInsets.top !== curInsets.top
  ) {
    return nextInsets;
  } else {
    return curInsets;
  }
}
export const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
export function useParentSafeAreaInsets(): ComputedRef<EdgeInsets | null> {
  const _SafeAreaInsetsContext = SafeAreaInsetsContext.read();
  return computed((): EdgeInsets | null => _SafeAreaInsetsContext.value);
}
export function useParentSafeAreaFrame(): ComputedRef<Rect | null> {
  const _SafeAreaFrameContext = SafeAreaFrameContext.read();
  return computed((): Rect | null => _SafeAreaFrameContext.value);
}
const NO_INSETS_ERROR =
  'No safe area value available. Make sure you are rendering `<SafeAreaProvider>` at the top of your app.';
export interface UseSafeAreaInsetsOptions {
  cornerAdaptation?: CornerAdaptation;
}
export function useSafeAreaInsets(
  options?: UseSafeAreaInsetsOptions,
): ComputedRef<EdgeInsets> {
  const _SafeAreaInsetsContext2 = SafeAreaInsetsContext.read();
  const _SafeAreaCornerAdaptedInsetsContext =
    SafeAreaCornerAdaptedInsetsContext.read();
  return computed((): EdgeInsets => {
    const cornerAdaptation = options?.cornerAdaptation;
    const regularInsets = _SafeAreaInsetsContext2.value;
    const cornerInsets = (
      cornerAdaptation
        ? _SafeAreaCornerAdaptedInsetsContext
        : _SafeAreaInsetsContext2
    ).value;
    const insets = cornerAdaptation
      ? ((cornerInsets as CornerAdaptedInsets | null)?.[cornerAdaptation] ??
        regularInsets)
      : regularInsets;
    if (insets == null) {
      throw new Error(NO_INSETS_ERROR);
    }
    return insets;
  });
}
export function useSafeAreaFrame(): ComputedRef<Rect> {
  const _SafeAreaFrameContext2 = SafeAreaFrameContext.read();
  return computed((): Rect => {
    const frame = _SafeAreaFrameContext2.value;
    if (frame == null) {
      throw new Error(NO_INSETS_ERROR);
    }
    return frame;
  });
}
export type WithSafeAreaInsetsProps = {
  insets: EdgeInsets;
};
export function withSafeAreaInsets(WrappedComponent: Component): Component {
  return defineComponent({
    inheritAttrs: false,
    setup(_props, { attrs, slots }) {
      const insets = useSafeAreaInsets();
      return () =>
        h(
          WrappedComponent,
          {
            ...attrs,
            insets: insets.value,
          },
          slots,
        );
    },
  });
}
export function useSafeArea(): ComputedRef<EdgeInsets> {
  const _useSafeAreaInsets = useSafeAreaInsets();
  return computed((): EdgeInsets => _useSafeAreaInsets.value);
}
export const SafeAreaConsumer = SafeAreaInsetsContext.Consumer;
export const SafeAreaContext = SafeAreaInsetsContext;
export { default as SafeAreaProvider } from './SafeAreaProvider.vue';
export { default as SafeAreaListener } from './SafeAreaListener.vue';
