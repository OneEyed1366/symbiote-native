import { createContextBridge } from '@symbiote-native/svelte/port-runtime';
import { mergeProps } from '@symbiote-native/svelte/port-runtime';
import type { Component, Snippet } from 'svelte';
import { StyleSheet } from '@symbiote-native/svelte';
import type { IViewProps as ViewProps } from '@symbiote-native/svelte';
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
  children?: Snippet;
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
export function useParentSafeAreaInsets(): {
  readonly current: EdgeInsets | null;
} {
  const _SafeAreaInsetsContext = SafeAreaInsetsContext.read();
  return {
    get current(): EdgeInsets | null {
      return _SafeAreaInsetsContext.current;
    },
  };
}
export function useParentSafeAreaFrame(): {
  readonly current: Rect | null;
} {
  const _SafeAreaFrameContext = SafeAreaFrameContext.read();
  return {
    get current(): Rect | null {
      return _SafeAreaFrameContext.current;
    },
  };
}
const NO_INSETS_ERROR =
  'No safe area value available. Make sure you are rendering `<SafeAreaProvider>` at the top of your app.';
export interface UseSafeAreaInsetsOptions {
  cornerAdaptation?: CornerAdaptation;
}
export function useSafeAreaInsets(options?: UseSafeAreaInsetsOptions): {
  readonly current: EdgeInsets;
} {
  const _SafeAreaInsetsContext2 = SafeAreaInsetsContext.read();
  const _SafeAreaCornerAdaptedInsetsContext =
    SafeAreaCornerAdaptedInsetsContext.read();
  return {
    get current(): EdgeInsets {
      const cornerAdaptation = options?.cornerAdaptation;
      const regularInsets = _SafeAreaInsetsContext2.current;
      const cornerInsets = (
        cornerAdaptation
          ? _SafeAreaCornerAdaptedInsetsContext
          : _SafeAreaInsetsContext2
      ).current;
      const insets = cornerAdaptation
        ? ((cornerInsets as CornerAdaptedInsets | null)?.[cornerAdaptation] ??
          regularInsets)
        : regularInsets;
      if (insets == null) {
        throw new Error(NO_INSETS_ERROR);
      }
      return insets;
    },
  };
}
export function useSafeAreaFrame(): {
  readonly current: Rect;
} {
  const _SafeAreaFrameContext2 = SafeAreaFrameContext.read();
  return {
    get current(): Rect {
      const frame = _SafeAreaFrameContext2.current;
      if (frame == null) {
        throw new Error(NO_INSETS_ERROR);
      }
      return frame;
    },
  };
}
export type WithSafeAreaInsetsProps = {
  insets: EdgeInsets;
};
export function withSafeAreaInsets<T>(
  WrappedComponent: Component<(T | T) & WithSafeAreaInsetsProps>,
): Component<T & {}> {
  return (_internals, props) => {
    const insets = useSafeAreaInsets();
    return WrappedComponent(
      _internals,
      mergeProps(props, {
        get insets() {
          return insets.current;
        },
      }),
    );
  };
}
export function useSafeArea(): {
  readonly current: EdgeInsets;
} {
  const _useSafeAreaInsets = useSafeAreaInsets();
  return {
    get current(): EdgeInsets {
      return _useSafeAreaInsets.current;
    },
  };
}
export const SafeAreaConsumer = SafeAreaInsetsContext.Consumer;
export const SafeAreaContext = SafeAreaInsetsContext;
export { default as SafeAreaProvider } from './SafeAreaProvider.svelte';
export { default as SafeAreaListener } from './SafeAreaListener.svelte';
