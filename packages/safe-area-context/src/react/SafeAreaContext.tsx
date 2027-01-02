declare const process: { env: { NODE_ENV?: string } };
import { createElement } from "react";
import * as React from 'react';
import { Dimensions, StyleSheet } from "@symbiote-native/react";
import type { IHostInstance as View, IViewProps as _ViewProps } from "@symbiote-native/react";
type ViewProps = Omit<_ViewProps, "onPress" | "onPressIn" | "onPressOut" | "onPressMove" | "onLongPress">;
import type { NativeProps as _NativeSafeAreaProviderProps } from "./specs/SafeAreaProviderSpec";
import './NativeSafeAreaProvider';
const NativeSafeAreaProvider = "RNCSafeAreaProvider";
import type { CornerAdaptation, CornerAdaptedInsets, EdgeInsets, InsetChangedEvent, Metrics, Rect } from './SafeArea.types';
const isDev = process.env.NODE_ENV !== 'production';
export const SafeAreaInsetsContext = React.createContext<EdgeInsets | null>(null);
if (isDev) {
  SafeAreaInsetsContext.displayName = 'SafeAreaInsetsContext';
}
export const SafeAreaFrameContext = React.createContext<Rect | null>(null);
if (isDev) {
  SafeAreaFrameContext.displayName = 'SafeAreaFrameContext';
}
export const SafeAreaCornerAdaptedInsetsContext = React.createContext<CornerAdaptedInsets | null>(null);
if (isDev) {
  SafeAreaCornerAdaptedInsetsContext.displayName = 'SafeAreaCornerAdaptedInsetsContext';
}
export interface SafeAreaProviderProps extends ViewProps {
  ref?: React.Ref<View>;
  children?: React.ReactNode;
  initialMetrics?: Metrics | null;
  initialSafeAreaInsets?: EdgeInsets | null;
}
export function SafeAreaProvider({
  children,
  initialMetrics,
  initialSafeAreaInsets,
  style,
  ref,
  ...others
}: SafeAreaProviderProps) {
  const parentInsets = useParentSafeAreaInsets();
  const parentFrame = useParentSafeAreaFrame();
  const parentCornerInsets = React.useContext(SafeAreaCornerAdaptedInsetsContext);
  const [insets, setInsets] = React.useState<EdgeInsets | null>(initialMetrics?.insets ?? initialSafeAreaInsets ?? parentInsets ?? null);
  const [cornerInsets, setCornerInsets] = React.useState<CornerAdaptedInsets | null>(initialMetrics ? {
    vertical: initialMetrics.verticalCornerAdaptedInsets ?? initialMetrics.insets,
    horizontal: initialMetrics.horizontalCornerAdaptedInsets ?? initialMetrics.insets
  } : initialSafeAreaInsets ? {
    vertical: initialSafeAreaInsets,
    horizontal: initialSafeAreaInsets
  } : parentCornerInsets);
  const [frame, setFrame] = React.useState<Rect>(initialMetrics?.frame ?? parentFrame ?? {
    x: 0,
    y: 0,
    width: Dimensions.get('window').width,
    height: Dimensions.get('window').height
  });
  const onInsetsChange = React.useCallback((event: InsetChangedEvent) => {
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
      } else {
        return curFrame;
      }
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
  }, []);
  const cornerInsetsValue = React.useMemo(() => cornerInsets ?? (insets != null ? {
    vertical: insets,
    horizontal: insets
  } : null), [cornerInsets, insets]);
  return createElement(NativeSafeAreaProvider, {
    ref: ref,
    style: [styles.fill, style],
    onInsetsChange: onInsetsChange,
    ...others
  }, insets != null ? <SafeAreaFrameContext value={frame}>
          <SafeAreaInsetsContext value={insets}>
            <SafeAreaCornerAdaptedInsetsContext value={cornerInsetsValue}>
              {children}
            </SafeAreaCornerAdaptedInsetsContext>
          </SafeAreaInsetsContext>
        </SafeAreaFrameContext> : null);
}
export interface SafeAreaListenerProps extends ViewProps {
  onChange: (data: {
    insets: EdgeInsets;
    frame: Rect;
  }) => void;
}
export function SafeAreaListener({
  onChange,
  style,
  children,
  ...others
}: SafeAreaListenerProps) {
  return createElement(NativeSafeAreaProvider, {
    ...others,
    style: [styles.fill, style],
    onInsetsChange: (e: Parameters<NonNullable<_NativeSafeAreaProviderProps["onInsetsChange"]>>[0]) => {
      onChange({
        insets: e.nativeEvent.insets,
        frame: e.nativeEvent.frame
      });
    }
  }, children);
}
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
function useParentSafeAreaInsets(): EdgeInsets | null {
  return React.useContext(SafeAreaInsetsContext);
}
function useParentSafeAreaFrame(): Rect | null {
  return React.useContext(SafeAreaFrameContext);
}
const NO_INSETS_ERROR = 'No safe area value available. Make sure you are rendering `<SafeAreaProvider>` at the top of your app.';
export interface UseSafeAreaInsetsOptions {
  cornerAdaptation?: CornerAdaptation;
}
export function useSafeAreaInsets(options?: UseSafeAreaInsetsOptions): EdgeInsets {
  const cornerAdaptation = options?.cornerAdaptation;
  const regularInsets = React.useContext(SafeAreaInsetsContext);
  const cornerInsets = React.useContext((cornerAdaptation ? SafeAreaCornerAdaptedInsetsContext : SafeAreaInsetsContext) as React.Context<EdgeInsets | CornerAdaptedInsets | null>);
  const insets = cornerAdaptation ? (cornerInsets as CornerAdaptedInsets | null)?.[cornerAdaptation] ?? regularInsets : regularInsets;
  if (insets == null) {
    throw new Error(NO_INSETS_ERROR);
  }
  return insets;
}
export function useSafeAreaFrame(): Rect {
  const frame = React.useContext(SafeAreaFrameContext);
  if (frame == null) {
    throw new Error(NO_INSETS_ERROR);
  }
  return frame;
}
export type WithSafeAreaInsetsProps = {
  insets: EdgeInsets;
};
export function withSafeAreaInsets<T>(WrappedComponent: React.ComponentType<(React.PropsWithoutRef<T> | T) & WithSafeAreaInsetsProps>): React.ForwardRefExoticComponent<React.PropsWithoutRef<T> & React.RefAttributes<unknown>> {
  return React.forwardRef<unknown, T>((props, ref) => {
    const insets = useSafeAreaInsets();
    return <WrappedComponent {...props} insets={insets} ref={ref} />;
  });
}
export function useSafeArea(): EdgeInsets {
  return useSafeAreaInsets();
}
export const SafeAreaConsumer = SafeAreaInsetsContext.Consumer;
export const SafeAreaContext = SafeAreaInsetsContext;
