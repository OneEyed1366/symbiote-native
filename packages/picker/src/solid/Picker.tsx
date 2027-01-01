import { asChild } from '@symbiote-native/solid/port-runtime';
import { splitProps } from 'solid-js';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { Platform } from "@symbiote-native/solid";
import PickerAndroid from './PickerAndroid';
import PickerIOS from './PickerIOS';
import PickerWindows from './PickerWindows';
import PickerMacOS from './PickerMacOS';
type TextStyleProp = import("@symbiote-native/solid").IStyleProp<import("@symbiote-native/solid").ITextStyle>;
import type { IColorValue as ColorValue } from "@symbiote-native/solid";
export const MODE_DIALOG = 'dialog';
export const MODE_DROPDOWN = 'dropdown';
type PickerItemProps = Readonly<{
  label: string;
  value?: number | string | null | undefined;
  color?: ColorValue;
  testID?: string;
}>;
export function PickerItem(props: PickerItemProps): JSX.Element {
  return asChild(props, () => {
    throw null;
  });
}
type PickerProps = Readonly<{
  children?: JSX.Element;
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
const Picker = (_props: PickerProps & Pick<import("solid-js").ComponentProps<typeof PickerIOS>, string extends keyof import("solid-js").ComponentProps<typeof PickerIOS> ? never : Exclude<keyof PickerProps, "children" | "ref"> & keyof import("solid-js").ComponentProps<typeof PickerIOS>> & Pick<import("solid-js").ComponentProps<typeof PickerMacOS>, string extends keyof import("solid-js").ComponentProps<typeof PickerMacOS> ? never : Exclude<keyof PickerProps, "children" | "ref"> & keyof import("solid-js").ComponentProps<typeof PickerMacOS>> & Pick<import("solid-js").ComponentProps<typeof PickerAndroid>, string extends keyof import("solid-js").ComponentProps<typeof PickerAndroid> ? never : Exclude<keyof PickerProps, "children" | "ref"> & keyof import("solid-js").ComponentProps<typeof PickerAndroid>> & Pick<import("solid-js").ComponentProps<typeof PickerWindows>, string extends keyof import("solid-js").ComponentProps<typeof PickerWindows> ? never : Exclude<keyof PickerProps, "children" | "ref"> & keyof import("solid-js").ComponentProps<typeof PickerWindows>> & {
  ref?: (handle: IPickerHandle) => void;
}) => {
  const [, props] = splitProps(_props, ["mode", "children", "ref"]);
  const pickerRef: {
    current: unknown | null;
  } = {
    current: null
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
  _props.ref?.(handle);
  return <>{Platform.OS === 'ios' ? <PickerIOS {...props} mode={_props.mode === undefined ? MODE_DIALOG : _props.mode}>{_props.children}</PickerIOS> : null}{!(Platform.OS === 'ios') && Platform.OS === 'macos' ? <PickerMacOS {...props} mode={_props.mode === undefined ? MODE_DIALOG : _props.mode}>{_props.children}</PickerMacOS> : null}{!(Platform.OS === 'ios') && !(Platform.OS === 'macos') && Platform.OS === 'android' ? <PickerAndroid ref={(node: typeof pickerRef.current) => {
      pickerRef.current = node;
    }} {...props} mode={_props.mode === undefined ? MODE_DIALOG : _props.mode}>
          {_props.children}
        </PickerAndroid> : null}{!(Platform.OS === 'ios') && !(Platform.OS === 'macos') && !(Platform.OS === 'android') && Platform.OS === 'windows' ? <PickerWindows {...props} mode={_props.mode === undefined ? MODE_DIALOG : _props.mode}>{_props.children}</PickerWindows> : null}</>;
};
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
