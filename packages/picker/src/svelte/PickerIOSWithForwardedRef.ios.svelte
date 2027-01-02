<script lang="ts">
import { forwardAttachments, hostProps } from '@symbiote-native/svelte/native-view-bridge';
import { childElements } from '@symbiote-native/svelte/port-runtime';
import { runEffect } from '@symbiote-native/svelte/port-runtime';
import './RNCPickerNativeComponent';
import { Commands as iOSPickerCommands } from './RNCPickerNativeComponent';
import { processColor } from '@symbiote-native/svelte';
import { styles } from './PickerIOS.ios';
import type { Props } from './PickerIOS.ios';

let {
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
  accessibilityHint,
  children,
  ...attachments
}: Props & {
  mode?: unknown;
} = $props();
const _children = childElements();
const nativePickerRef: {
  current: import("@symbiote-native/svelte").IHostInstance | null;
} = {
  current: null
};
let nativeSelectedIndex = $state.raw<{
  value: number | null | undefined;
}>({
  value: null
});
const _useMemo = $derived.by(() => {
  const [items, selectedIndex] = (() => {
    children;
    let selectedIndex = 0;
    const items = _children<Record<string, unknown> & {
      color?: import("@symbiote-native/engine").IColorValue;
    }>().map((child, index) => {
      if (child === null) {
        return null;
      }
      if (child.props.value === selectedValue) {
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
const parsedNumberOfLines = $derived.by(() => {
  let parsedNumberOfLines = Math.round(numberOfLines ?? 1);
  if (parsedNumberOfLines < 1) {
    parsedNumberOfLines = 1;
  }
  return parsedNumberOfLines;
});
runEffect(() => {
  let jsValue = 0;
  _children().forEach(function (child: any, index: number) {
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
}, [() => selectedValue, () => nativeSelectedIndex, () => children]);
const _onChange = (event: any) => {
  onChange?.(event);
  onValueChange?.(event.nativeEvent.newValue, event.nativeEvent.newIndex);
  nativeSelectedIndex = {
    value: event.nativeEvent.newIndex
  };
};
</script>

<view style={style}>
  <svelte:element this={'RNCPicker'} {@attach hostProps({
  themeVariant: themeVariant,
  testID: testID,
  accessibilityLabel: accessibilityLabel,
  accessibilityHint: accessibilityHint,
  style: [styles.pickerIOS, itemStyle],
  items: _useMemo.items,
  onChange: _onChange,
  numberOfLines: parsedNumberOfLines,
  selectedIndex: _useMemo.selectedIndex,
  selectionColor: processColor(selectionColor)
})} {@attach (node: import('@symbiote-native/svelte').IHostInstance) => { nativePickerRef.current = node; }} {@attach forwardAttachments(() => attachments)} />
</view>
{@render children?.()}
