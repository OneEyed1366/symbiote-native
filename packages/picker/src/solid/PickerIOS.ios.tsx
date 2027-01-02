import { NativeView } from '@symbiote-native/solid/port-runtime';
import { asChild } from '@symbiote-native/solid/port-runtime';
import { childElements } from '@symbiote-native/solid/port-runtime';
import { runEffect } from '@symbiote-native/solid/port-runtime';
import { createMemo, createSignal } from 'solid-js';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { processColor, StyleSheet } from "@symbiote-native/solid";
import { Commands as iOSPickerCommands } from './RNCPickerNativeComponent';
const RNCPickerNativeComponent = "RNCPicker";
import type { INativeSyntheticEvent as NativeSyntheticEvent } from "@symbiote-native/solid";
import type { IViewProps as ViewProps } from "@symbiote-native/solid";
import type { IColorValue as ColorValue } from "@symbiote-native/solid";
type ViewStyleProp = import("@symbiote-native/solid").IStyleProp<import("@symbiote-native/solid").IViewStyle>;
type PickerIOSChangeEvent = NativeSyntheticEvent<Readonly<{
  newValue: number | string;
  newIndex: number;
}>>;
type Label = string | number;
type Props = Readonly<ViewProps & {
  children?: JSX.Element;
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
export const PickerIOSItem = (props: ItemProps) => {
  return asChild(props);
};
const PickerIOSWithForwardedRef = (props: Props & {
  mode?: unknown;
} & {
  ref?: (handle: import("@symbiote-native/solid").IHostInstance) => void;
}) => {
  const nativePickerRef: {
    current: import("@symbiote-native/solid").IHostInstance | null;
  } = {
    current: null
  };
  const [nativeSelectedIndex, setNativeSelectedIndex] = createSignal<{
    value: number | null | undefined;
  }>({
    value: null
  });
  const _useMemo = createMemo(() => {
    const [items, selectedIndex] = (() => {
      let selectedIndex = 0;
      const items = childElements<Record<string, unknown> & {
        color?: import("@symbiote-native/engine").IColorValue;
      }>(() => props.children).map((child, index) => {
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
  const parsedNumberOfLines = createMemo(() => {
    let parsedNumberOfLines = Math.round(props.numberOfLines ?? 1);
    if (parsedNumberOfLines < 1) {
      parsedNumberOfLines = 1;
    }
    return parsedNumberOfLines;
  });
  runEffect(() => {
    const _nativeSelectedIndex = nativeSelectedIndex();
    let jsValue = 0;
    childElements(() => props.children).forEach(function (child: any, index: number) {
      if (child.props.value === props.selectedValue) {
        jsValue = index;
      }
    });
    const shouldUpdateNativePicker = _nativeSelectedIndex.value != null && _nativeSelectedIndex.value !== jsValue;
    if (shouldUpdateNativePicker && nativePickerRef.current) {
      if (Object(globalThis)?.nativeFabricUIManager) {
        iOSPickerCommands.setNativeSelectedIndex(nativePickerRef.current, jsValue);
      } else {
        nativePickerRef.current.setNativeProps({
          selectedIndex: jsValue
        });
      }
    }
  }, [() => props.selectedValue, () => nativeSelectedIndex(), () => props.children]);
  const _onChange = (event: any) => {
    props.onChange?.(event);
    props.onValueChange?.(event.nativeEvent.newValue, event.nativeEvent.newIndex);
    setNativeSelectedIndex({
      value: event.nativeEvent.newIndex
    });
  };
  return <view style={props.style}>
      <NativeView view={RNCPickerNativeComponent} ref={(node: import("@symbiote-native/solid").IHostInstance) => {
      nativePickerRef.current = node;
      props.ref?.(node);
    }} themeVariant={props.themeVariant} testID={props.testID} accessibilityLabel={props.accessibilityLabel} accessibilityHint={props.accessibilityHint} style={[styles.pickerIOS, props.itemStyle]} items={_useMemo().items} onChange={_onChange} numberOfLines={parsedNumberOfLines()} selectedIndex={_useMemo().selectedIndex} selectionColor={processColor(props.selectionColor)} />
    </view>;
};
const styles = StyleSheet.create({
  pickerIOS: {
    height: 216
  }
});
export default PickerIOSWithForwardedRef;
