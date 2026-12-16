import type { VNodeChild } from '@vue/runtime-core';
type TextStyleProp = import('@symbiote-native/vue').IStyleProp<
  import('@symbiote-native/vue').ITextStyle
>;
import type { IColorValue as ColorValue } from '@symbiote-native/vue';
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
export type PickerProps = Readonly<{
  children?: VNodeChild;
  style?: TextStyleProp | null | undefined;
  selectedValue?: number | string | null | undefined;
  onValueChange?:
    | ((itemValue: string | number, itemIndex: number) => unknown)
    | null
    | undefined;
  enabled?: boolean | null | undefined;
  mode?: 'dialog' | 'dropdown' | null | undefined;
  itemStyle?: TextStyleProp | null | undefined;
  prompt?: string | null | undefined;
  placeholder?: string | null | undefined;
  testID?: string | null | undefined;
  numberOfLines?: number | null | undefined;
  accessibilityLabel?: string | null | undefined;
}>;
export function _invokePlatformRef(node: unknown, key: string) {
  if (node == null) return;
  if (typeof node !== 'object' && typeof node !== 'function')
    throw new TypeError(key);
  const method: unknown = Reflect.get(node, key);
  if (typeof method !== 'function') throw new TypeError(key);
  Reflect.apply(method, node, []);
}
export type IPickerHandle = {
  blur: () => void;
  focus: () => void;
};
export { default } from './Picker.vue';
