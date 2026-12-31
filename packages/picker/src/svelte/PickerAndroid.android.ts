import type { Snippet } from 'svelte';
import type { INativeSyntheticEvent as NativeSyntheticEvent } from '@symbiote-native/svelte';
type TextStyleProp = import('@symbiote-native/svelte').IStyleProp<
  import('@symbiote-native/svelte').ITextStyle
>;
export const MODE_DROPDOWN = 'dropdown';
export type PickerAndroidProps = Readonly<{
  children?: Snippet;
  style?: TextStyleProp | null | undefined;
  selectedValue?: number | string | null | undefined;
  enabled?: boolean | null | undefined;
  mode?: 'dialog' | 'dropdown' | null | undefined;
  onBlur?: (e: NativeSyntheticEvent<undefined>) => unknown;
  onFocus?: (e: NativeSyntheticEvent<undefined>) => unknown;
  onValueChange?:
    | ((
        itemValue: string | number | null | undefined,
        itemIndex: number,
      ) => unknown)
    | null
    | undefined;
  prompt?: string | null | undefined;
  testID?: string;
  dropdownIconColor?: string;
  numberOfLines?: number | null | undefined;
  accessibilityLabel?: ConstructorParameters<
    | typeof import('./AndroidDropdownPickerNativeComponent').default
    | typeof import('./AndroidDialogPickerNativeComponent').default
  >[0]['accessibilityLabel'];
  dropdownIconRippleColor?: import('@symbiote-native/engine').IColorValue;
}>;
export type PickerRef = import('@symbiote-native/svelte').IHostInstance;
export { default } from './PickerAndroid.android.svelte';
