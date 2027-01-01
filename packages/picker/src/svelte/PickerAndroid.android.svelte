<script lang="ts">
import { hostProps } from '@symbiote-native/svelte/native-view-bridge';
import { childElements } from '@symbiote-native/svelte/port-runtime';
import { runEffect } from '@symbiote-native/svelte/port-runtime';
import { Commands as AndroidDialogPickerCommands } from './AndroidDialogPickerNativeComponent';
import './AndroidDialogPickerNativeComponent';
import { Commands as AndroidDropdownPickerCommands } from './AndroidDropdownPickerNativeComponent';
import './AndroidDropdownPickerNativeComponent';
import { UIManager } from '@symbiote-native/svelte';
import { findNodeHandle } from '@symbiote-native/svelte';
import { processColor } from '@symbiote-native/svelte';
import { MODE_DROPDOWN } from './PickerAndroid.android';
import type { PickerAndroidProps } from './PickerAndroid.android';

let {
  mode,
  selectedValue,
  onValueChange: _onValueChange,
  accessibilityLabel,
  enabled,
  onBlur,
  onFocus,
  prompt,
  style,
  dropdownIconColor,
  dropdownIconRippleColor,
  testID,
  numberOfLines,
  children: _children
}: PickerAndroidProps = $props();
const _children2 = childElements();
const pickerRef: {
  current: import("@symbiote-native/svelte").IHostInstance | null;
} = {
  current: null
};
const FABRIC_ENABLED = !!Object(globalThis)?.nativeFabricUIManager;
let nativeSelectedIndex = $state.raw<{
  value: Parameters<NonNullable<ConstructorParameters<typeof import('./AndroidDropdownPickerNativeComponent').default | typeof import('./AndroidDialogPickerNativeComponent').default>[0]["onSelect"]>>[0]["nativeEvent"]["position"] | null;
}>({
  value: null
});
const handle = {
  blur: () => {
    const viewManagerConfig = UIManager.getViewManagerConfig(mode === MODE_DROPDOWN ? 'RNCAndroidDialogPicker' : 'RNCAndroidDropdownPicker');
    if (!viewManagerConfig.Commands) {
      return;
    }
    if (FABRIC_ENABLED) {
      if (mode === MODE_DROPDOWN) {
        AndroidDropdownPickerCommands.blur(pickerRef.current);
      } else {
        AndroidDialogPickerCommands.blur(pickerRef.current);
      }
    } else {
      UIManager.dispatchViewManagerCommand(findNodeHandle(pickerRef.current), viewManagerConfig.Commands.blur, []);
    }
  },
  focus: () => {
    const viewManagerConfig = UIManager.getViewManagerConfig(mode === MODE_DROPDOWN ? 'RNCAndroidDialogPicker' : 'RNCAndroidDropdownPicker');
    if (!viewManagerConfig.Commands) {
      return;
    }
    if (FABRIC_ENABLED) {
      if (mode === MODE_DROPDOWN) {
        AndroidDropdownPickerCommands.focus(pickerRef.current);
      } else {
        AndroidDialogPickerCommands.focus(pickerRef.current);
      }
    } else {
      UIManager.dispatchViewManagerCommand(findNodeHandle(pickerRef.current), viewManagerConfig.Commands.focus, []);
    }
  }
};
export const blur = handle.blur;
export const focus = handle.focus;
runEffect(() => {
  const _selected = _useMemo.selected;
  let jsValue = 0;
  _children2().map((child, index) => {
    if (child === null) {
      return null;
    }
    if (child?.props?.value === selectedValue) {
      jsValue = index;
    }
  });
  const shouldUpdateNativePicker = nativeSelectedIndex.value != null && nativeSelectedIndex.value !== jsValue;
  if (shouldUpdateNativePicker && pickerRef.current) {
    if (FABRIC_ENABLED) {
      if (mode === MODE_DROPDOWN) {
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
}, [() => selectedValue, () => nativeSelectedIndex, () => _children, () => FABRIC_ENABLED, () => mode, () => _useMemo.selected]);
const _useMemo = $derived.by(() => {
  const [items, selected] = (() => {
    _children;
    let selected = 0;
    const items = _children2<Record<string, unknown> & {
      color?: import("@symbiote-native/engine").IColorValue;
    } & {
      style?: import("@symbiote-native/engine").ITextStyle;
    }>().map((child, index) => {
      if (child === null) {
        return null;
      }
      if (child?.props?.value === selectedValue) {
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
  const onValueChange = _onValueChange;
  if (onValueChange != null) {
    if (position >= 0) {
      const children = _children2<{
        value?: Parameters<NonNullable<PickerAndroidProps["onValueChange"]>>[0];
      }>().filter(item => item != null);
      const value = children[position]?.props?.value;
      if (value !== undefined) {
        onValueChange(value, position);
      }
    } else {
      onValueChange(null, position);
    }
  }
  nativeSelectedIndex = {
    value: position
  };
};
const Picker = $derived.by(() => mode === MODE_DROPDOWN ? "RNCAndroidDropdownPicker" : "RNCAndroidDialogPicker");
const rootProps = $derived.by(() => ({
  accessibilityLabel: accessibilityLabel,
  enabled: enabled,
  items: _useMemo.items,
  onBlur: onBlur,
  onFocus: onFocus,
  onSelect,
  prompt: prompt,
  selected: _useMemo.selected,
  style: style,
  dropdownIconColor: processColor(dropdownIconColor),
  dropdownIconRippleColor: processColor(dropdownIconRippleColor),
  testID: testID,
  numberOfLines: numberOfLines
}));
</script>

<svelte:element this={Picker} {@attach hostProps({
  ...rootProps
})} {@attach (node: import('@symbiote-native/svelte').IHostInstance) => { pickerRef.current = node; }} />
{@render _children?.()}
