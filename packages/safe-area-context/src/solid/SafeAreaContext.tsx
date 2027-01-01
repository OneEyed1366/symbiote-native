import { NativeView } from '@symbiote-native/solid/port-runtime';
import { createContextBridge } from '@symbiote-native/solid/port-runtime';
import { createMemo, createSignal, splitProps } from 'solid-js';
import type { Accessor, Component } from 'solid-js';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { Dimensions, StyleSheet } from "@symbiote-native/solid";
import type { IViewProps as ViewProps } from "@symbiote-native/solid";
import type { NativeProps as _NativeSafeAreaProviderProps } from "./specs/SafeAreaProviderSpec";
import './NativeSafeAreaProvider';
const NativeSafeAreaProvider = "RNCSafeAreaProvider";
import type { CornerAdaptation, CornerAdaptedInsets, EdgeInsets, InsetChangedEvent, Metrics, Rect } from './SafeArea.types';
export const SafeAreaInsetsContext = createContextBridge<EdgeInsets | null>("SafeAreaInsetsContext", null);
export const SafeAreaFrameContext = createContextBridge<Rect | null>("SafeAreaFrameContext", null);
export const SafeAreaCornerAdaptedInsetsContext = createContextBridge<CornerAdaptedInsets | null>("SafeAreaCornerAdaptedInsetsContext", null);
type ISafeAreaProviderProps = ViewProps & {
  children?: JSX.Element;
  initialMetrics?: Metrics | null;
  initialSafeAreaInsets?: EdgeInsets | null;
};
export const SafeAreaProvider = (props: ISafeAreaProviderProps) => {
  const [, others] = splitProps(props, ["initialMetrics", "initialSafeAreaInsets", "style", "children"]);
  const parentInsets = useParentSafeAreaInsets();
  const parentFrame = useParentSafeAreaFrame();
  const parentCornerInsets = SafeAreaCornerAdaptedInsetsContext.read();
  const [insets, setInsets] = createSignal<EdgeInsets | null>(props.initialMetrics?.insets ?? props.initialSafeAreaInsets ?? parentInsets() ?? null);
  const initialCornerInsets = () => {
    if (props.initialMetrics) return {
      vertical: props.initialMetrics.verticalCornerAdaptedInsets ?? props.initialMetrics.insets,
      horizontal: props.initialMetrics.horizontalCornerAdaptedInsets ?? props.initialMetrics.insets
    };
    if (props.initialSafeAreaInsets) return {
      vertical: props.initialSafeAreaInsets,
      horizontal: props.initialSafeAreaInsets
    };
    return parentCornerInsets();
  };
  const [cornerInsets, setCornerInsets] = createSignal<CornerAdaptedInsets | null>(initialCornerInsets());
  const [frame, setFrame] = createSignal<Rect>(props.initialMetrics?.frame ?? parentFrame() ?? {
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
    setFrame(curFrame => {
      if (nextFrame && (nextFrame.height !== curFrame.height || nextFrame.width !== curFrame.width || nextFrame.x !== curFrame.x || nextFrame.y !== curFrame.y)) {
        return nextFrame;
      }
      return curFrame;
    });
    setInsets(curInsets => pickInsets(curInsets, nextInsets));
    setCornerInsets(curInsets => {
      const vertical = pickInsets(curInsets?.vertical ?? null, nextVerticalInsets);
      const horizontal = pickInsets(curInsets?.horizontal ?? null, nextHorizontalInsets);
      if (curInsets && vertical === curInsets.vertical && horizontal === curInsets.horizontal) {
        return curInsets;
      }
      return {
        vertical,
        horizontal
      };
    });
  };
  const cornerInsetsValue = createMemo(() => {
    const _insets = insets();
    return cornerInsets() ?? (_insets == null ? null : {
      vertical: _insets,
      horizontal: _insets
    });
  });
  return <NativeView view={NativeSafeAreaProvider} style={[styles.fill, props.style]} onInsetsChange={onInsetsChange} {...others}>
      {insets() == null ? null : <SafeAreaFrameContext.Provider value={() => frame()}>
          <SafeAreaInsetsContext.Provider value={() => insets()}>
            <SafeAreaCornerAdaptedInsetsContext.Provider value={() => cornerInsetsValue()}>
              {props.children}
            </SafeAreaCornerAdaptedInsetsContext.Provider>
          </SafeAreaInsetsContext.Provider>
        </SafeAreaFrameContext.Provider>}
    </NativeView>;
};
type ISafeAreaListenerProps = ViewProps & {
  onChange: (data: {
    insets: EdgeInsets;
    frame: Rect;
  }) => void;
};
export const SafeAreaListener = (props: ISafeAreaListenerProps) => {
  const [, others] = splitProps(props, ["onChange", "style", "children"]);
  return <NativeView view={NativeSafeAreaProvider} {...others} style={[styles.fill, props.style]} onInsetsChange={(e: Parameters<NonNullable<_NativeSafeAreaProviderProps["onInsetsChange"]>>[0]) => {
    props.onChange({
      insets: e.nativeEvent.insets,
      frame: e.nativeEvent.frame
    });
  }}>
      {props.children}
    </NativeView>;
};
function pickInsets(curInsets: EdgeInsets | null, nextInsets: EdgeInsets): EdgeInsets {
  if (curInsets === null) return nextInsets;
  const verticalChanged = nextInsets.bottom !== curInsets.bottom || nextInsets.top !== curInsets.top;
  const horizontalChanged = nextInsets.left !== curInsets.left || nextInsets.right !== curInsets.right;
  if (verticalChanged || horizontalChanged) return nextInsets;
  return curInsets;
}
const styles = StyleSheet.create({
  fill: {
    flex: 1
  }
});
function useParentSafeAreaInsets(): Accessor<EdgeInsets | null> {
  const _SafeAreaInsetsContext = SafeAreaInsetsContext.read();
  return createMemo((): EdgeInsets | null => _SafeAreaInsetsContext());
}
function useParentSafeAreaFrame(): Accessor<Rect | null> {
  const _SafeAreaFrameContext = SafeAreaFrameContext.read();
  return createMemo((): Rect | null => _SafeAreaFrameContext());
}
const NO_INSETS_ERROR = 'No safe area value available. Make sure you are rendering `<SafeAreaProvider>` at the top of your app.';
type IUseSafeAreaInsetsOptions = {
  cornerAdaptation?: CornerAdaptation;
};
export function useSafeAreaInsets(options?: IUseSafeAreaInsetsOptions): Accessor<EdgeInsets> {
  const _SafeAreaInsetsContext2 = SafeAreaInsetsContext.read();
  const _SafeAreaCornerAdaptedInsetsContext = SafeAreaCornerAdaptedInsetsContext.read();
  return createMemo((): EdgeInsets => {
    const cornerAdaptation = options?.cornerAdaptation;
    const regularInsets = _SafeAreaInsetsContext2();
    const cornerInsets = (cornerAdaptation ? _SafeAreaCornerAdaptedInsetsContext : _SafeAreaInsetsContext2)();
    const insets = cornerAdaptation ? (cornerInsets as CornerAdaptedInsets | null)?.[cornerAdaptation] ?? regularInsets : regularInsets;
    if (insets == null) {
      throw new Error(NO_INSETS_ERROR);
    }
    return insets;
  });
}
export function useSafeAreaFrame(): Accessor<Rect> {
  const _SafeAreaFrameContext2 = SafeAreaFrameContext.read();
  return createMemo((): Rect => {
    const frame = _SafeAreaFrameContext2();
    if (frame == null) {
      throw new Error(NO_INSETS_ERROR);
    }
    return frame;
  });
}
type IWithSafeAreaInsetsProps = {
  insets: EdgeInsets;
};
export function withSafeAreaInsets<T>(WrappedComponent: Component<(T | T) & IWithSafeAreaInsetsProps>): Component<T & NonNullable<unknown>> {
  return props => {
    const insets = useSafeAreaInsets();
    return <WrappedComponent {...props} insets={insets()} />;
  };
}
export function useSafeArea(): Accessor<EdgeInsets> {
  const _useSafeAreaInsets = useSafeAreaInsets();
  return createMemo((): EdgeInsets => _useSafeAreaInsets());
}
export const SafeAreaConsumer = SafeAreaInsetsContext.Consumer;
export const SafeAreaContext = SafeAreaInsetsContext;

export type { ISafeAreaProviderProps as SafeAreaProviderProps, ISafeAreaListenerProps as SafeAreaListenerProps, IUseSafeAreaInsetsOptions as UseSafeAreaInsetsOptions, IWithSafeAreaInsetsProps as WithSafeAreaInsetsProps };
