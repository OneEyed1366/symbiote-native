'use strict';

import { createElement } from "react";
import { isValidElement as _isValidElement } from 'react';
function _childProps<P = Record<string, unknown>>(item: unknown, required: true): P;
function _childProps<P = Record<string, unknown>>(item: unknown, required: boolean): P | undefined;
function _childProps<P>(item: unknown, required: boolean): P | undefined {
  if (_isValidElement<P>(item)) return item.props;
  if (required) throw new TypeError('Expected an element with props');
  return undefined;
}
import * as React from 'react';
import { processColor, StyleSheet } from "@symbiote-native/react";
import { Commands as iOSPickerCommands } from './RNCPickerNativeComponent';
const RNCPickerNativeComponent = "RNCPicker";
import type { INativeSyntheticEvent as NativeSyntheticEvent } from "@symbiote-native/react";
import type { IViewProps as _ViewProps } from "@symbiote-native/react";
type IViewProps = Omit<_ViewProps, "onPress" | "onPressIn" | "onPressOut" | "onPressMove" | "onLongPress">;
import type { IColorValue as ColorValue } from "@symbiote-native/react";
type IViewStyleProp = import("react-native").StyleProp<import("react-native").ViewStyle>;
type IPickerIOSChangeEvent = NativeSyntheticEvent<Readonly<{
  newValue: number | string;
  newIndex: number;
}>>;
type ILabel = string | number;
type IProps = Readonly<IViewProps & {
  children?: React.ReactNode;
  itemStyle?: IViewStyleProp | null | undefined;
  numberOfLines?: number | null | undefined;
  onChange?: ((event: IPickerIOSChangeEvent) => unknown) | null | undefined;
  onValueChange?: ((itemValue: string | number, itemIndex: number) => unknown) | null | undefined;
  selectedValue?: number | string | null | undefined;
  selectionColor?: string | null | undefined;
  themeVariant?: string | null | undefined;
}>;
type IItemProps = Readonly<{
  label: ILabel | null | undefined;
  value?: number | string | null | undefined;
  color?: ColorValue | null | undefined;
  testID?: string | null | undefined;
}>;
type ICallbackRef<T> = (arg0: T) => unknown;
type IObjectRef<T> = {
  current: T;
};
type IRef<T> = ICallbackRef<T> | IObjectRef<T>;
function useMergeRefs<T>(...refs: ReadonlyArray<IRef<T> | null | undefined>): ICallbackRef<T> {
  const refsRef = React.useRef(refs);
  refsRef.current = refs;
  return React.useCallback((current: T) => {
    for (const ref of refsRef.current) {
      if (ref != null) {
        if (typeof ref === 'function') {
          ref(current);
        } else {
          ref.current = current;
        }
      }
    }
  }, []);
}
const PickerIOSItem = (_props: IItemProps): null => {
  return null;
};
const PickerIOSWithForwardedRef: React.ComponentType<IProps & {
  ref?: React.Ref<import("@symbiote-native/react").IHostInstance>;
}> = React.forwardRef(function PickerIOS(props: IProps & {
  mode?: unknown;
}, forwardedRef: React.Ref<import("@symbiote-native/react").IHostInstance>): React.ReactNode {
  const {
    children,
    selectedValue,
    selectionColor,
    themeVariant,
    testID,
    itemStyle,
    numberOfLines,
    onChange,
    onValueChange,
    style,
    accessibilityLabel,
    accessibilityHint
  } = props;
  const nativePickerRef = React.useRef<import("@symbiote-native/react").IHostInstance | null>(null);
  const ref = useMergeRefs(nativePickerRef, forwardedRef);
  const [nativeSelectedIndex, setNativeSelectedIndex] = React.useState<{
    value: number | null | undefined;
  }>({
    value: null
  });
  const [items, selectedIndex] = React.useMemo(() => {
    let matchedIndex = 0;
    const pickerItems = React.Children.toArray(children).map((child, index) => {
      if (child === null) {
        return null;
      }
      if (_childProps<Record<string, unknown> & {
        color?: import("@symbiote-native/engine").IColorValue;
      }>(child, true).value === selectedValue) {
        matchedIndex = index;
      }
      return {
        value: _childProps<Record<string, unknown> & {
          color?: import("@symbiote-native/engine").IColorValue;
        }>(child, true).value,
        label: _childProps<Record<string, unknown> & {
          color?: import("@symbiote-native/engine").IColorValue;
        }>(child, true).label,
        textColor: processColor(_childProps<Record<string, unknown> & {
          color?: import("@symbiote-native/engine").IColorValue;
        }>(child, true).color),
        testID: _childProps<Record<string, unknown> & {
          color?: import("@symbiote-native/engine").IColorValue;
        }>(child, true).testID
      };
    });
    return [pickerItems, matchedIndex];
  }, [children, selectedValue]);
  let parsedNumberOfLines = Math.round(numberOfLines ?? 1);
  if (parsedNumberOfLines < 1) {
    parsedNumberOfLines = 1;
  }
  React.useLayoutEffect(() => {
    let jsValue = 0;
    React.Children.toArray(children).forEach(function (child: any, index: number) {
      if (child.props.value === selectedValue) {
        jsValue = index;
      }
    });
    const shouldUpdateNativePicker = nativeSelectedIndex.value != null && nativeSelectedIndex.value !== jsValue;
    if (shouldUpdateNativePicker && nativePickerRef.current) {
      if (Object(globalThis)?.nativeFabricUIManager) {
        iOSPickerCommands.setNativeSelectedIndex(nativePickerRef.current, jsValue);
      } else {
        nativePickerRef.current.setNativeProps({
          selectedIndex: jsValue
        });
      }
    }
  }, [selectedValue, nativeSelectedIndex, children]);
  const _onChange = React.useCallback((event: any) => {
    onChange?.(event);
    onValueChange?.(event.nativeEvent.newValue, event.nativeEvent.newIndex);
    setNativeSelectedIndex({
      value: event.nativeEvent.newIndex
    });
  }, [onChange, onValueChange]);
  return createElement('view', { style }, createElement(RNCPickerNativeComponent, {
      ref: ref,
      themeVariant: themeVariant,
      testID: testID,
      accessibilityLabel: accessibilityLabel,
      accessibilityHint: accessibilityHint,
      style: [styles.pickerIOS, itemStyle],
      items: items,
      onChange: _onChange,
      numberOfLines: parsedNumberOfLines,
      selectedIndex: selectedIndex,
      selectionColor: processColor(selectionColor)
    }));
});
const styles = StyleSheet.create({
  pickerIOS: {
    height: 216
  }
});
export default Object.assign(PickerIOSWithForwardedRef, {
  Item: PickerIOSItem
});
