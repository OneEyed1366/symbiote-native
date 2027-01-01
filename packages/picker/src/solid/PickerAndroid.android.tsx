import { NativeView } from '@symbiote-native/solid/port-runtime';
import { childElements } from '@symbiote-native/solid/port-runtime';
import { runEffect } from '@symbiote-native/solid/port-runtime';
import { createMemo, createSignal } from 'solid-js';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { findNodeHandle, processColor, UIManager } from "@symbiote-native/solid";
import type { INativeSyntheticEvent as NativeSyntheticEvent } from "@symbiote-native/solid";
import { Commands as AndroidDialogPickerCommands } from './AndroidDialogPickerNativeComponent';
const AndroidDialogPickerNativeComponent = "RNCAndroidDialogPicker";
import { Commands as AndroidDropdownPickerCommands } from './AndroidDropdownPickerNativeComponent';
const AndroidDropdownPickerNativeComponent = "RNCAndroidDropdownPicker";
type TextStyleProp = import("@symbiote-native/solid").IStyleProp<import("@symbiote-native/solid").ITextStyle>;
const MODE_DROPDOWN = 'dropdown';
type PickerAndroidProps = Readonly<{
  children?: JSX.Element;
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
export type PickerRef = import("@symbiote-native/solid").IHostInstance;
const PickerAndroid = (props: PickerAndroidProps & {
  ref?: (handle: unknown) => void;
}) => {
  const pickerRef: {
    current: import("@symbiote-native/solid").IHostInstance | null;
  } = {
    current: null
  };
  const FABRIC_ENABLED = !!Object(globalThis)?.nativeFabricUIManager;
  const [nativeSelectedIndex, setNativeSelectedIndex] = createSignal<{
    value: Parameters<NonNullable<ConstructorParameters<typeof import('./AndroidDropdownPickerNativeComponent').default | typeof import('./AndroidDialogPickerNativeComponent').default>[0]["onSelect"]>>[0]["nativeEvent"]["position"] | null;
  }>({
    value: null
  });
  const handle = {
    blur: () => {
      const viewManagerConfig = UIManager.getViewManagerConfig(props.mode === MODE_DROPDOWN ? 'RNCAndroidDialogPicker' : 'RNCAndroidDropdownPicker');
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
      const viewManagerConfig = UIManager.getViewManagerConfig(props.mode === MODE_DROPDOWN ? 'RNCAndroidDialogPicker' : 'RNCAndroidDropdownPicker');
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
  props.ref?.(handle);
  runEffect(() => {
    const _nativeSelectedIndex = nativeSelectedIndex();
    const _selected = _useMemo().selected;
    let jsValue = 0;
    childElements(() => props.children).map((child, index) => {
      if (child === null) {
        return null;
      }
      if (child?.props?.value === props.selectedValue) {
        jsValue = index;
      }
    });
    const shouldUpdateNativePicker = _nativeSelectedIndex.value != null && _nativeSelectedIndex.value !== jsValue;
    if (shouldUpdateNativePicker && pickerRef.current) {
      if (FABRIC_ENABLED) {
        if (props.mode === MODE_DROPDOWN) {
          AndroidDropdownPickerCommands.setNativeSelected(pickerRef.current, _selected);
        } else {
          AndroidDialogPickerCommands.setNativeSelected(pickerRef.current, _selected);
        }
      } else {
        pickerRef.current.setNativeProps({
          selected: _selected
        });
      }
    }
  }, [() => props.selectedValue, () => nativeSelectedIndex(), () => props.children, () => FABRIC_ENABLED, () => props.mode, () => _useMemo().selected]);
  const _useMemo = createMemo(() => {
    const [items, selected] = (() => {
      let selected = 0;
      const items = childElements<Record<string, unknown> & {
        color?: import("@symbiote-native/engine").IColorValue;
      } & {
        style?: import("@symbiote-native/engine").ITextStyle;
      }>(() => props.children).map((child, index) => {
        if (child === null) {
          return null;
        }
        if (child?.props?.value === props.selectedValue) {
          selected = index;
        }
        const {
          enabled = true
        } = child.props || {};
        const {
          color,
          contentDescription,
          label,
          style = {}
        } = child.props || {};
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
    })();
    return {
      items: items,
      selected: selected
    };
  });
  const onSelect = ({
    nativeEvent
  }: Parameters<NonNullable<ConstructorParameters<typeof import('./AndroidDropdownPickerNativeComponent').default | typeof import('./AndroidDialogPickerNativeComponent').default>[0]["onSelect"]>>[0]) => {
    const {
      position
    } = nativeEvent;
    const onValueChange = props.onValueChange;
    if (onValueChange != null) {
      if (position >= 0) {
        const children = childElements<{
          value?: Parameters<NonNullable<PickerAndroidProps["onValueChange"]>>[0];
        }>(() => props.children).filter(item => item != null);
        const value = children[position]?.props?.value;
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
  };
  const Picker = createMemo(() => props.mode === MODE_DROPDOWN ? AndroidDropdownPickerNativeComponent : AndroidDialogPickerNativeComponent);
  const rootProps = createMemo(() => ({
    accessibilityLabel: props.accessibilityLabel,
    enabled: props.enabled,
    items: _useMemo().items,
    onBlur: props.onBlur,
    onFocus: props.onFocus,
    onSelect,
    prompt: props.prompt,
    selected: _useMemo().selected,
    style: props.style,
    dropdownIconColor: processColor(props.dropdownIconColor),
    dropdownIconRippleColor: processColor(props.dropdownIconRippleColor),
    testID: props.testID,
    numberOfLines: props.numberOfLines
  }));
  return <NativeView view={Picker()} ref={(node: import("@symbiote-native/solid").IHostInstance) => {
    pickerRef.current = node;
  }} {...rootProps()} />;
};
export default PickerAndroid;
