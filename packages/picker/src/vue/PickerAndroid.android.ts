import { Children } from '@symbiote-native/vue/port-runtime';
import { hostInstance } from '@symbiote-native/vue/port-runtime';
import { runEffect } from '@symbiote-native/vue/port-runtime';
import { computed, defineComponent, h, shallowRef } from '@vue/runtime-core';
import type { VNodeChild } from '@vue/runtime-core';
import { findNodeHandle, processColor, UIManager } from "@symbiote-native/vue";
import type { INativeSyntheticEvent as NativeSyntheticEvent } from "@symbiote-native/vue";
import { Commands as AndroidDialogPickerCommands } from './AndroidDialogPickerNativeComponent';
const AndroidDialogPickerNativeComponent = "RNCAndroidDialogPicker";
import { Commands as AndroidDropdownPickerCommands } from './AndroidDropdownPickerNativeComponent';
const AndroidDropdownPickerNativeComponent = "RNCAndroidDropdownPicker";
type TextStyleProp = import("@symbiote-native/vue").IStyleProp<import("@symbiote-native/vue").ITextStyle>;
const MODE_DROPDOWN = 'dropdown';
type PickerAndroidProps = Readonly<{
  children?: VNodeChild;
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
export type PickerRef = import("@symbiote-native/vue").IHostInstance;
const PickerAndroid = defineComponent((props: PickerAndroidProps, {
  slots,
  expose
}) => {
  const pickerRef: {
    current: import("@symbiote-native/vue").IHostInstance | null;
  } = {
    current: null
  };
  const FABRIC_ENABLED = !!Object(globalThis)?.nativeFabricUIManager;
  const nativeSelectedIndex = shallowRef<{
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
  expose(handle);
  runEffect(() => {
    const _selected = _useMemo.value.selected;
    let jsValue = 0;
    Children.toArray(slots.default?.()).map((child, index) => {
      if (child === null) {
        return null;
      }
      if (child?.props?.value === props.selectedValue) {
        jsValue = index;
      }
    });
    const shouldUpdateNativePicker = nativeSelectedIndex.value.value != null && nativeSelectedIndex.value.value !== jsValue;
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
  }, [() => props.selectedValue, () => nativeSelectedIndex.value, () => slots.default?.(), () => FABRIC_ENABLED, () => props.mode, () => _useMemo.value.selected]);
  const _useMemo = computed(() => {
    const [items, selected] = (() => {
      let selected = 0;
      const items = Children.toArray(slots.default?.()).map((child, index) => {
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
        const children = Children.toArray(slots.default?.()).filter(item => item != null);
        const value = children[position]?.props?.value;
        if (value !== undefined) {
          onValueChange(value, position);
        }
      } else {
        onValueChange(null, position);
      }
    }
    nativeSelectedIndex.value = {
      value: position
    };
  };
  const Picker = computed(() => props.mode === MODE_DROPDOWN ? AndroidDropdownPickerNativeComponent : AndroidDialogPickerNativeComponent);
  const rootProps = computed(() => ({
    accessibilityLabel: props.accessibilityLabel,
    enabled: props.enabled,
    items: _useMemo.value.items,
    onBlur: props.onBlur,
    onFocus: props.onFocus,
    onSelect,
    prompt: props.prompt,
    selected: _useMemo.value.selected,
    style: props.style,
    dropdownIconColor: processColor(props.dropdownIconColor),
    dropdownIconRippleColor: processColor(props.dropdownIconRippleColor),
    testID: props.testID,
    numberOfLines: props.numberOfLines
  }));
  return () => h(Picker.value, {
    ...rootProps.value,
    ref: node => {
      pickerRef.current = hostInstance(node) ?? null;
    }
  }, []);
}, {
  name: "PickerAndroid",
  props: ["mode", "selectedValue", "onValueChange", "accessibilityLabel", "enabled", "onBlur", "onFocus", "prompt", "style", "dropdownIconColor", "dropdownIconRippleColor", "testID", "numberOfLines"]
});
export default PickerAndroid;
