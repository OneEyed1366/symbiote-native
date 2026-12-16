import { defineComponent, useTemplateRef } from '@vue/runtime-core';
import type { VNodeChild } from '@vue/runtime-core';
import { Platform } from "@symbiote-native/vue";
import PickerAndroid from './PickerAndroid';
import PickerIOS from './PickerIOS';
import PickerWindows from './PickerWindows';
import PickerMacOS from './PickerMacOS';
type TextStyleProp = import("@symbiote-native/vue").IStyleProp<import("@symbiote-native/vue").ITextStyle>;
import type { IColorValue as ColorValue } from "@symbiote-native/vue";
export const MODE_DIALOG = 'dialog';
export const MODE_DROPDOWN = 'dropdown';
type PickerItemProps = Readonly<{
  label: string;
  value?: number | string | null | undefined;
  color?: ColorValue;
  testID?: string;
}>;
export function PickerItem(_props: PickerItemProps): VNodeChild {
  throw null;
}
type PickerProps = Readonly<{
  children?: VNodeChild;
  style?: TextStyleProp | null | undefined;
  selectedValue?: number | string | null | undefined;
  onValueChange?: ((itemValue: string | number, itemIndex: number) => unknown) | null | undefined;
  enabled?: boolean | null | undefined;
  mode?: "dialog" | "dropdown" | null | undefined;
  itemStyle?: TextStyleProp | null | undefined;
  prompt?: string | null | undefined;
  placeholder?: string | null | undefined;
  testID?: string | null | undefined;
  numberOfLines?: number | null | undefined;
  accessibilityLabel?: string | null | undefined;
}>;
const Picker = defineComponent((props: PickerProps, {
  slots,
  expose,
  attrs: _attrs2
}) => {
  const _attrs: Record<string, unknown> = _attrs2;
  const pickerRefTemplate = useTemplateRef<unknown>("pickerRefChild");
  const pickerRef = {
    get current() {
      return pickerRefTemplate.value;
    }
  };
  const blur = () => {
    _invokePlatformRef(pickerRef.current, "blur");
  };
  const focus = () => {
    _invokePlatformRef(pickerRef.current, "focus");
  };
  const handle: IPickerHandle = {
    blur,
    focus
  };
  expose(handle);
  return () => <>{Platform.OS === 'ios' ? <PickerIOS {..._attrs} mode={props.mode === undefined ? MODE_DIALOG : props.mode}>{slots.default?.()}</PickerIOS> : null}{!(Platform.OS === 'ios') && Platform.OS === 'macos' ? <PickerMacOS {..._attrs} mode={props.mode === undefined ? MODE_DIALOG : props.mode}>{slots.default?.()}</PickerMacOS> : null}{!(Platform.OS === 'ios') && !(Platform.OS === 'macos') && Platform.OS === 'android' ? <PickerAndroid ref="pickerRefChild" {..._attrs} mode={props.mode === undefined ? MODE_DIALOG : props.mode}>
          {slots.default?.()}
        </PickerAndroid> : null}{!(Platform.OS === 'ios') && !(Platform.OS === 'macos') && !(Platform.OS === 'android') && Platform.OS === 'windows' ? <PickerWindows {..._attrs} mode={props.mode === undefined ? MODE_DIALOG : props.mode}>{slots.default?.()}</PickerWindows> : null}</>;
}, {
  name: "Picker",
  props: ["mode"],
  inheritAttrs: false
});
export default Picker;
function _invokePlatformRef(node: unknown, key: string) {
  if (node == null) return;
  if (typeof node !== 'object' && typeof node !== 'function') throw new TypeError(key);
  const method: unknown = Reflect.get(node, key);
  if (typeof method !== 'function') throw new TypeError(key);
  Reflect.apply(method, node, []);
}
export type IPickerHandle = {
  blur: () => void;
  focus: () => void;
};
