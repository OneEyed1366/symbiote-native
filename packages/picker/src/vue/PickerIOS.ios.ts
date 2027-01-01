import { Children } from '@symbiote-native/vue/port-runtime';
import { hostInstance } from '@symbiote-native/vue/port-runtime';
import { runEffect } from '@symbiote-native/vue/port-runtime';
import { computed, defineComponent, h, shallowRef } from '@vue/runtime-core';
import type { VNodeChild } from '@vue/runtime-core';
import { processColor, StyleSheet } from "@symbiote-native/vue";
import { Commands as iOSPickerCommands } from './RNCPickerNativeComponent';
const RNCPickerNativeComponent = "RNCPicker";
import type { INativeSyntheticEvent as NativeSyntheticEvent } from "@symbiote-native/vue";
import type { IViewProps as ViewProps } from "@symbiote-native/vue";
import type { IColorValue as ColorValue } from "@symbiote-native/vue";
type ViewStyleProp = import("@symbiote-native/vue").IStyleProp<import("@symbiote-native/vue").IViewStyle>;
type PickerIOSChangeEvent = NativeSyntheticEvent<Readonly<{
  newValue: number | string;
  newIndex: number;
}>>;
type Label = string | number;
type Props = Readonly<ViewProps & {
  children?: VNodeChild;
  itemStyle?: ViewStyleProp | null | undefined;
  numberOfLines?: number | null | undefined;
  onChange?: ((event: PickerIOSChangeEvent) => unknown) | null | undefined;
  onValueChange?: ((itemValue: string | number, itemIndex: number) => unknown) | null | undefined;
  selectedValue?: number | string | null | undefined;
  selectionColor?: string | null | undefined;
  themeVariant?: string | null | undefined;
}>;
type ItemProps = Readonly<{
  label: Label | null | undefined;
  value?: number | string | null | undefined;
  color?: ColorValue | null | undefined;
  testID?: string | null | undefined;
}>;
type CallbackRef<T> = (arg0: T) => unknown;
type ObjectRef<T> = {
  current: T;
};
export type Ref<T> = CallbackRef<T> | ObjectRef<T>;
export const PickerIOSItem = defineComponent((props: ItemProps, {
  slots
}) => {
  return () => null;
}, {
  name: "PickerIOSItem",
  props: []
});
const PickerIOSWithForwardedRef = defineComponent((props: Props & {
  mode?: unknown;
}, {
  slots,
  expose
}) => {
  const nativePickerRef: {
    current: import("@symbiote-native/vue").IHostInstance | null;
  } = {
    current: null
  };
  const nativeSelectedIndex = shallowRef<{
    value: number | null | undefined;
  }>({
    value: null
  });
  const _useMemo = computed(() => {
    const [items, selectedIndex] = (() => {
      let selectedIndex = 0;
      const items = Children.toArray(slots.default?.()).map((child, index) => {
        if (child === null) {
          return null;
        }
        if (child.props.value === props.selectedValue) {
          selectedIndex = index;
        }
        return {
          value: child.props.value,
          label: child.props.label,
          textColor: processColor(child.props.color),
          testID: child.props.testID
        };
      });
      return [items, selectedIndex];
    })();
    return {
      items: items,
      selectedIndex: selectedIndex
    };
  });
  const parsedNumberOfLines = computed(() => {
    let parsedNumberOfLines = Math.round(props.numberOfLines ?? 1);
    if (parsedNumberOfLines < 1) {
      parsedNumberOfLines = 1;
    }
    return parsedNumberOfLines;
  });
  runEffect(() => {
    let jsValue = 0;
    Children.toArray(slots.default?.()).forEach(function (child: any, index: number) {
      if (child.props.value === props.selectedValue) {
        jsValue = index;
      }
    });
    const shouldUpdateNativePicker = nativeSelectedIndex.value.value != null && nativeSelectedIndex.value.value !== jsValue;
    if (shouldUpdateNativePicker && nativePickerRef.current) {
      if (Object(globalThis)?.nativeFabricUIManager) {
        iOSPickerCommands.setNativeSelectedIndex(nativePickerRef.current, jsValue);
      } else {
        nativePickerRef.current.setNativeProps({
          selectedIndex: jsValue
        });
      }
    }
  }, [() => props.selectedValue, () => nativeSelectedIndex.value, () => slots.default?.()]);
  const _onChange = (event: any) => {
    props.onChange?.(event);
    props.onValueChange?.(event.nativeEvent.newValue, event.nativeEvent.newIndex);
    nativeSelectedIndex.value = {
      value: event.nativeEvent.newIndex
    };
  };
  const handle = {
    measure: (...args: Parameters<import("@symbiote-native/vue").IHostInstance["measure"]>) => nativePickerRef.current?.measure(...args),
    measureInWindow: (...args: Parameters<import("@symbiote-native/vue").IHostInstance["measureInWindow"]>) => nativePickerRef.current?.measureInWindow(...args),
    measureLayout: (...args: Parameters<import("@symbiote-native/vue").IHostInstance["measureLayout"]>) => nativePickerRef.current?.measureLayout(...args),
    setNativeProps: (...args: Parameters<import("@symbiote-native/vue").IHostInstance["setNativeProps"]>) => nativePickerRef.current?.setNativeProps(...args),
    focus: (...args: Parameters<import("@symbiote-native/vue").IHostInstance["focus"]>) => nativePickerRef.current?.focus(...args),
    blur: (...args: Parameters<import("@symbiote-native/vue").IHostInstance["blur"]>) => nativePickerRef.current?.blur(...args)
  };
  expose(handle);
  return () => h('view', { style: props.style }, [
      h(RNCPickerNativeComponent, {
      themeVariant: props.themeVariant,
      testID: props.testID,
      accessibilityLabel: props.accessibilityLabel,
      accessibilityHint: props.accessibilityHint,
      style: [styles.pickerIOS, props.itemStyle],
      items: _useMemo.value.items,
      onChange: _onChange,
      numberOfLines: parsedNumberOfLines.value,
      selectedIndex: _useMemo.value.selectedIndex,
      selectionColor: processColor(props.selectionColor),
      ref: node => {
        nativePickerRef.current = hostInstance(node) ?? null;
      }
    }, [])
    ]);
}, {
  name: "PickerIOSWithForwardedRef",
  props: ["selectedValue", "selectionColor", "themeVariant", "testID", "itemStyle", "numberOfLines", "onChange", "onValueChange", "style", "accessibilityLabel", "accessibilityHint"]
});
const styles = StyleSheet.create({
  pickerIOS: {
    height: 216
  }
});
export default PickerIOSWithForwardedRef;
