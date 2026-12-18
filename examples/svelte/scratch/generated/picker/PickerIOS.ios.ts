import type { Snippet } from 'svelte';
import { StyleSheet } from '@symbiote-native/svelte';
import type { INativeSyntheticEvent as NativeSyntheticEvent } from '@symbiote-native/svelte';
import type { IViewProps as ViewProps } from '@symbiote-native/svelte';
import type { IColorValue as ColorValue } from '@symbiote-native/svelte';
type ViewStyleProp = import('@symbiote-native/svelte').IStyleProp<
  import('@symbiote-native/svelte').IViewStyle
>;
type PickerIOSChangeEvent = NativeSyntheticEvent<
  Readonly<{
    newValue: number | string;
    newIndex: number;
  }>
>;
type Label = string | number;
export type Props = Readonly<
  ViewProps & {
    children?: Snippet;
    itemStyle?: ViewStyleProp | null | undefined;
    numberOfLines?: number | null | undefined;
    onChange?: ((event: PickerIOSChangeEvent) => unknown) | null | undefined;
    onValueChange?:
      | ((itemValue: string | number, itemIndex: number) => unknown)
      | null
      | undefined;
    selectedValue?: number | string | null | undefined;
    selectionColor?: string | null | undefined;
    themeVariant?: string | null | undefined;
  }
>;
export type ItemProps = Readonly<{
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
export const styles = StyleSheet.create({
  pickerIOS: {
    height: 216,
  },
});
export { default as PickerIOSItem } from './PickerIOSItem.ios.svelte';
export { default } from './PickerIOSWithForwardedRef.ios.svelte';
