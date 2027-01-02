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
import { findNodeHandle, processColor, UIManager } from "@symbiote-native/react";
import type { INativeSyntheticEvent as NativeSyntheticEvent } from "@symbiote-native/react";
import { Commands as AndroidDialogPickerCommands } from './AndroidDialogPickerNativeComponent';
const AndroidDialogPickerNativeComponent = "RNCAndroidDialogPicker";
import { Commands as AndroidDropdownPickerCommands } from './AndroidDropdownPickerNativeComponent';
const AndroidDropdownPickerNativeComponent = "RNCAndroidDropdownPicker";
type TextStyleProp = import("react-native").StyleProp<import("react-native").TextStyle>;
const MODE_DROPDOWN = 'dropdown';
type PickerAndroidProps = Readonly<{
  children?: React.ReactNode;
  style?: TextStyleProp | null | undefined;
  selectedValue?: number | string | null | undefined;
  enabled?: boolean | null | undefined;
  mode?: "dialog" | "dropdown" | null | undefined;
  onBlur?: (e: NativeSyntheticEvent<undefined>) => unknown;
  onFocus?: (e: NativeSyntheticEvent<undefined>) => unknown;
  onValueChange?: ((itemValue: string | number | null | undefined, itemIndex: number) => unknown) | null | undefined;
  prompt?: string | null | undefined;
  testID?: string;
  dropdownIconColor?: string;
  numberOfLines?: number | null | undefined;
  accessibilityLabel?: ConstructorParameters<typeof import('./AndroidDropdownPickerNativeComponent').default | typeof import('./AndroidDialogPickerNativeComponent').default>[0]["accessibilityLabel"];
  dropdownIconRippleColor?: import("@symbiote-native/engine").IColorValue;
}>;
function PickerAndroid(props: PickerAndroidProps, ref: import("react").ForwardedRef<{
  blur(): void;
  focus(): void;
}>): React.ReactNode {
  const pickerRef = React.useRef<import("@symbiote-native/react").IHostInstance>(null);
  const FABRIC_ENABLED = !!Object(globalThis)?.nativeFabricUIManager;
  const [nativeSelectedIndex, setNativeSelectedIndex] = React.useState<{
    value: Parameters<NonNullable<ConstructorParameters<typeof import('./AndroidDropdownPickerNativeComponent').default | typeof import('./AndroidDialogPickerNativeComponent').default>[0]["onSelect"]>>[0]["nativeEvent"]["position"] | null;
  }>({
    value: null
  });
  React.useImperativeHandle(ref, () => {
    const viewManagerConfig = UIManager.getViewManagerConfig(props.mode === MODE_DROPDOWN ? 'RNCAndroidDialogPicker' : 'RNCAndroidDropdownPicker');
    return {
      blur: () => {
        if (!viewManagerConfig.Commands) {
          return;
        }
        if (FABRIC_ENABLED) {
          if (props.mode === MODE_DROPDOWN) {
            AndroidDropdownPickerCommands.blur(pickerRef.current);
          } else {
            AndroidDialogPickerCommands.blur(pickerRef.current);
          }
        } else {
          UIManager.dispatchViewManagerCommand(findNodeHandle(pickerRef.current), viewManagerConfig.Commands.blur, []);
        }
      },
      focus: () => {
        if (!viewManagerConfig.Commands) {
          return;
        }
        if (FABRIC_ENABLED) {
          if (props.mode === MODE_DROPDOWN) {
            AndroidDropdownPickerCommands.focus(pickerRef.current);
          } else {
            AndroidDialogPickerCommands.focus(pickerRef.current);
          }
        } else {
          UIManager.dispatchViewManagerCommand(findNodeHandle(pickerRef.current), viewManagerConfig.Commands.focus, []);
        }
      }
    };
  });
  const [items, selected] = React.useMemo(() => {
    let selected = 0;
    const items = React.Children.toArray(props.children).map((child, index) => {
      if (child === null) {
        return null;
      }
      if (_childProps<Record<string, unknown> & {
        color?: import("@symbiote-native/engine").IColorValue;
      } & {
        style?: import("@symbiote-native/engine").ITextStyle;
      }>(child, false)?.value === props.selectedValue) {
        selected = index;
      }
      const {
        enabled = true
      } = _childProps<Record<string, unknown> & {
        color?: import("@symbiote-native/engine").IColorValue;
      } & {
        style?: import("@symbiote-native/engine").ITextStyle;
      }>(child, false) || {};
      const {
        color,
        contentDescription,
        label,
        style = {}
      } = _childProps<Record<string, unknown> & {
        color?: import("@symbiote-native/engine").IColorValue;
      } & {
        style?: import("@symbiote-native/engine").ITextStyle;
      }>(child, false) || {};
      const processedColor = processColor(color);
      return {
        color: color == null ? null : processedColor,
        contentDescription,
        label: String(label),
        enabled,
        style: {
          ...style,
          fontSize: style.fontSize ?? 0,
          color: style.color ? processColor(style.color) : null,
          backgroundColor: style.backgroundColor ? processColor(style.backgroundColor) : null
        }
      };
    });
    return [items, selected];
  }, [props.children, props.selectedValue]);
  React.useLayoutEffect(() => {
    let jsValue = 0;
    React.Children.toArray(props.children).map((child, index) => {
      if (child === null) {
        return null;
      }
      if (_childProps(child, false)?.value === props.selectedValue) {
        jsValue = index;
      }
    });
    const shouldUpdateNativePicker = nativeSelectedIndex.value != null && nativeSelectedIndex.value !== jsValue;
    if (shouldUpdateNativePicker && pickerRef.current) {
      if (FABRIC_ENABLED) {
        if (props.mode === MODE_DROPDOWN) {
          AndroidDropdownPickerCommands.setNativeSelected(pickerRef.current, selected);
        } else {
          AndroidDialogPickerCommands.setNativeSelected(pickerRef.current, selected);
        }
      } else {
        pickerRef.current.setNativeProps({
          selected
        });
      }
    }
  }, [props.selectedValue, nativeSelectedIndex, props.children, FABRIC_ENABLED, props.mode, selected]);
  const onSelect = React.useCallback(({
    nativeEvent
  }: Parameters<NonNullable<ConstructorParameters<typeof import('./AndroidDropdownPickerNativeComponent').default | typeof import('./AndroidDialogPickerNativeComponent').default>[0]["onSelect"]>>[0]) => {
    const {
      position
    } = nativeEvent;
    const onValueChange = props.onValueChange;
    if (onValueChange != null) {
      if (position >= 0) {
        const children = React.Children.toArray(props.children).filter(item => item != null);
        const value = _childProps<{
          value?: Parameters<NonNullable<PickerAndroidProps["onValueChange"]>>[0];
        }>(children[position], false)?.value;
        if (value !== undefined) {
          onValueChange(value, position);
        }
      } else {
        onValueChange(null, position);
      }
    }
    setNativeSelectedIndex({
      value: position
    });
  }, [props.children, props.onValueChange]);
  const Picker = props.mode === MODE_DROPDOWN ? AndroidDropdownPickerNativeComponent : AndroidDialogPickerNativeComponent;
  const rootProps = {
    accessibilityLabel: props.accessibilityLabel,
    enabled: props.enabled,
    items,
    onBlur: props.onBlur,
    onFocus: props.onFocus,
    onSelect,
    prompt: props.prompt,
    selected,
    style: props.style,
    dropdownIconColor: processColor(props.dropdownIconColor),
    dropdownIconRippleColor: processColor(props.dropdownIconRippleColor),
    testID: props.testID,
    numberOfLines: props.numberOfLines
  };
  return createElement(Picker, {
    ref: pickerRef,
    ...rootProps
  });
}
export default React.forwardRef<{
  blur(): void;
  focus(): void;
}, PickerAndroidProps>(PickerAndroid);
