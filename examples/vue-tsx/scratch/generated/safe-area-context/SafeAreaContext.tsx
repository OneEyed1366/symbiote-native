import { createContextBridge } from './context-bridge';
import { computed, defineComponent, h, shallowRef } from '@vue/runtime-core';
import type { Component, ComputedRef } from '@vue/runtime-core';
import { Dimensions, StyleSheet } from "@symbiote-native/vue";
import type { IViewProps as ViewProps } from "@symbiote-native/vue";
import type { NativeProps as _NativeSafeAreaProviderProps } from "./specs/NativeSafeAreaProvider";
import './NativeSafeAreaProvider';
const NativeSafeAreaProvider = "RNCSafeAreaProvider";
import type { CornerAdaptation, CornerAdaptedInsets, EdgeInsets, InsetChangedEvent, Metrics, Rect } from './SafeArea.types';
export const SafeAreaInsetsContext = createContextBridge<EdgeInsets | null>("SafeAreaInsetsContext", null);
export const SafeAreaFrameContext = createContextBridge<Rect | null>("SafeAreaFrameContext", null);
export const SafeAreaCornerAdaptedInsetsContext = createContextBridge<CornerAdaptedInsets | null>("SafeAreaCornerAdaptedInsetsContext", null);
export interface SafeAreaProviderProps extends ViewProps {
  initialMetrics?: Metrics | null;
  initialSafeAreaInsets?: EdgeInsets | null;
}
export const SafeAreaProvider = defineComponent((props: SafeAreaProviderProps, {
  slots
}) => {
  const parentInsets = useParentSafeAreaInsets();
  const parentFrame = useParentSafeAreaFrame();
  const parentCornerInsets = SafeAreaCornerAdaptedInsetsContext.read();
  const insets = shallowRef<EdgeInsets | null>(props.initialMetrics?.insets ?? props.initialSafeAreaInsets ?? parentInsets.value ?? null);
  const cornerInsets = shallowRef<CornerAdaptedInsets | null>(props.initialMetrics ? {
    vertical: props.initialMetrics.verticalCornerAdaptedInsets ?? props.initialMetrics.insets,
    horizontal: props.initialMetrics.horizontalCornerAdaptedInsets ?? props.initialMetrics.insets
  } : props.initialSafeAreaInsets ? {
    vertical: props.initialSafeAreaInsets,
    horizontal: props.initialSafeAreaInsets
  } : parentCornerInsets.value);
  const frame = shallowRef<Rect>(props.initialMetrics?.frame ?? parentFrame.value ?? {
    x: 0,
    y: 0,
    width: Dimensions.get('window').width,
    height: Dimensions.get('window').height
  });
  const onInsetsChange = (event: InsetChangedEvent) => {
    const {
      nativeEvent: {
        frame: nextFrame,
        insets: nextInsets,
        verticalCornerAdaptedInsets: nextVerticalInsets = nextInsets,
        horizontalCornerAdaptedInsets: nextHorizontalInsets = nextInsets
      }
    } = event;
    frame.value = (curFrame => {
      if (nextFrame && (nextFrame.height !== curFrame.height || nextFrame.width !== curFrame.width || nextFrame.x !== curFrame.x || nextFrame.y !== curFrame.y)) {
        return nextFrame;
      } else {
        return curFrame;
      }
    })(frame.value);
    insets.value = (curInsets => pickInsets(curInsets, nextInsets))(insets.value);
    cornerInsets.value = (curInsets => {
      const vertical = pickInsets(curInsets?.vertical ?? null, nextVerticalInsets);
      const horizontal = pickInsets(curInsets?.horizontal ?? null, nextHorizontalInsets);
      if (curInsets && vertical === curInsets.vertical && horizontal === curInsets.horizontal) {
        return curInsets;
      }
      return {
        vertical,
        horizontal
      };
    })(cornerInsets.value);
  };
  const cornerInsetsValue = computed(() => cornerInsets.value ?? (insets.value != null ? {
    vertical: insets.value,
    horizontal: insets.value
  } : null));
  SafeAreaCornerAdaptedInsetsContext.provide(cornerInsetsValue);
  SafeAreaInsetsContext.provide(insets);
  SafeAreaFrameContext.provide(frame);
  return () => h(NativeSafeAreaProvider, {
    style: [styles.fill, props.style],
    onInsetsChange: onInsetsChange
  }, [insets.value != null ? <>
          <>
            <>
              {slots.default?.()}
            </>
          </>
        </> : null]);
}, {
  name: "SafeAreaProvider",
  props: ["initialMetrics", "initialSafeAreaInsets", "style"]
});
export interface SafeAreaListenerProps extends ViewProps {
  onChange: (data: {
    insets: EdgeInsets;
    frame: Rect;
  }) => void;
}
export const SafeAreaListener = defineComponent((props: SafeAreaListenerProps, {
  slots
}) => {
  return () => h(NativeSafeAreaProvider, {
    style: [styles.fill, props.style],
    onInsetsChange: (e: Parameters<NonNullable<_NativeSafeAreaProviderProps["onInsetsChange"]>>[0]) => {
      props.onChange({
        insets: e.nativeEvent.insets,
        frame: e.nativeEvent.frame
      });
    }
  }, [slots.default?.()]);
}, {
  name: "SafeAreaListener",
  props: ["onChange", "style"]
});
function pickInsets(curInsets: EdgeInsets | null, nextInsets: EdgeInsets): EdgeInsets {
  if (!curInsets || nextInsets.bottom !== curInsets.bottom || nextInsets.left !== curInsets.left || nextInsets.right !== curInsets.right || nextInsets.top !== curInsets.top) {
    return nextInsets;
  } else {
    return curInsets;
  }
}
const styles = StyleSheet.create({
  fill: {
    flex: 1
  }
});
function useParentSafeAreaInsets(): ComputedRef<EdgeInsets | null> {
  const _SafeAreaInsetsContext = SafeAreaInsetsContext.read();
  return computed((): EdgeInsets | null => _SafeAreaInsetsContext.value);
}
function useParentSafeAreaFrame(): ComputedRef<Rect | null> {
  const _SafeAreaFrameContext = SafeAreaFrameContext.read();
  return computed((): Rect | null => _SafeAreaFrameContext.value);
}
const NO_INSETS_ERROR = 'No safe area value available. Make sure you are rendering `<SafeAreaProvider>` at the top of your app.';
export interface UseSafeAreaInsetsOptions {
  cornerAdaptation?: CornerAdaptation;
}
export function useSafeAreaInsets(options?: UseSafeAreaInsetsOptions): ComputedRef<EdgeInsets> {
  const _SafeAreaInsetsContext2 = SafeAreaInsetsContext.read();
  const _SafeAreaCornerAdaptedInsetsContext = SafeAreaCornerAdaptedInsetsContext.read();
  return computed((): EdgeInsets => {
    const cornerAdaptation = options?.cornerAdaptation;
    const regularInsets = _SafeAreaInsetsContext2.value;
    const cornerInsets = (cornerAdaptation ? _SafeAreaCornerAdaptedInsetsContext : _SafeAreaInsetsContext2).value;
    const insets = cornerAdaptation ? (cornerInsets as CornerAdaptedInsets | null)?.[cornerAdaptation] ?? regularInsets : regularInsets;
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
    setup(_props, {
      attrs,
      slots
    }) {
      const insets = useSafeAreaInsets();
      return () => h(WrappedComponent, {
        ...attrs,
        insets: insets.value
      }, slots);
    }
  });
}
export function useSafeArea(): ComputedRef<EdgeInsets> {
  const _useSafeAreaInsets = useSafeAreaInsets();
  return computed((): EdgeInsets => _useSafeAreaInsets.value);
}
export const SafeAreaConsumer = SafeAreaInsetsContext.Consumer;
export const SafeAreaContext = SafeAreaInsetsContext;
