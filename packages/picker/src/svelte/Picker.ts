import type { Snippet } from 'svelte';
type TextStyleProp = import('@symbiote-native/svelte').IStyleProp<
  import('@symbiote-native/svelte').ITextStyle
>;
import type { IColorValue as ColorValue } from '@symbiote-native/svelte';
export const MODE_DIALOG = 'dialog';
export const MODE_DROPDOWN = 'dropdown';
export type PickerItemProps = Readonly<{
  label: string;
  value?: number | string | null | undefined;
  color?: ColorValue;
  testID?: string;
}>;
export type PickerProps = Readonly<{
  children?: Snippet;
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
export { default as PickerItem } from './PickerItem.svelte';
export { default } from './Picker.svelte';
