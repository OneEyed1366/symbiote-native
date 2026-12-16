<script setup lang="ts">
import { computed, shallowRef, useSlots } from 'vue';
import { Children } from './children';
import { hostInstance } from './host-instance';
import { runEffect } from './effect';
import { Commands as AndroidDialogPickerCommands } from './AndroidDialogPickerNativeComponent';
import './AndroidDialogPickerNativeComponent';
import { Commands as AndroidDropdownPickerCommands } from './AndroidDropdownPickerNativeComponent';
import './AndroidDropdownPickerNativeComponent';
import { UIManager } from '@symbiote-native/vue';
import { findNodeHandle } from '@symbiote-native/vue';
import { processColor } from '@symbiote-native/vue';
import { MODE_DROPDOWN } from './PickerAndroid.android';

const {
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
  numberOfLines
} = defineProps(["mode","selectedValue","onValueChange","accessibilityLabel","enabled","onBlur","onFocus","prompt","style","dropdownIconColor","dropdownIconRippleColor","testID","numberOfLines"]);
const slots = useSlots();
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
defineExpose(handle);
runEffect(() => {
  let jsValue = 0;
  Children.toArray(slots.default?.()).map((child, index) => {
    if (child === null) {
      return null;
    }
    if (child?.props?.value === selectedValue) {
      jsValue = index;
    }
  });
  const shouldUpdateNativePicker = nativeSelectedIndex.value.value != null && nativeSelectedIndex.value.value !== jsValue;
  if (shouldUpdateNativePicker && pickerRef.current) {
    if (FABRIC_ENABLED) {
      if (mode === MODE_DROPDOWN) {
        AndroidDropdownPickerCommands.setNativeSelected(pickerRef.current, selected.value);
      } else {
        AndroidDialogPickerCommands.setNativeSelected(pickerRef.current, selected.value);
      }
    } else {
      pickerRef.current.setNativeProps({
        selected: selected.value
      });
    }
  }
}, [() => selectedValue, () => nativeSelectedIndex.value, () => slots.default?.(), () => FABRIC_ENABLED, () => mode, () => selected.value]);
const _useMemo = computed(() => {
  const [items, selected] = (() => {
    let selected = 0;
    const items = Children.toArray(slots.default?.()).map((child, index) => {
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
const items = computed(() => _useMemo.value.items);
const selected = computed(() => _useMemo.value.selected);
const onSelect = ({
  nativeEvent
}: Parameters<NonNullable<ConstructorParameters<typeof import('./AndroidDropdownPickerNativeComponent').default | typeof import('./AndroidDialogPickerNativeComponent').default>[0]["onSelect"]>>[0]) => {
  const {
    position
  } = nativeEvent;
  const onValueChange = _onValueChange;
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
const Picker = computed(() => mode === MODE_DROPDOWN ? "RNCAndroidDropdownPicker" : "RNCAndroidDialogPicker");
const rootProps = computed(() => ({
  accessibilityLabel: accessibilityLabel,
  enabled: enabled,
  items: items.value,
  onBlur: onBlur,
  onFocus: onFocus,
  onSelect,
  prompt: prompt,
  selected: selected.value,
  style: style,
  dropdownIconColor: processColor(dropdownIconColor),
  dropdownIconRippleColor: processColor(dropdownIconRippleColor),
  testID: testID,
  numberOfLines: numberOfLines
}));
</script>

<template>
  <Picker :ref="(node: unknown) => { pickerRef.current = hostInstance(node) ?? null; }" v-bind="rootProps" />
</template>
