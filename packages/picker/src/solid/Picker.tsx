import { asChild } from '@symbiote-native/solid/port-runtime';
import { splitProps } from 'solid-js';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { Platform } from "@symbiote-native/solid";
import PickerAndroid from './PickerAndroid';
import PickerIOS from './PickerIOS';
import PickerWindows from './PickerWindows';
import PickerMacOS from './PickerMacOS';
type ITextStyleProp = import("@symbiote-native/solid").IStyleProp<import("@symbiote-native/solid").ITextStyle>;
import type { IColorValue as ColorValue } from "@symbiote-native/solid";
export const MODE_DIALOG = 'dialog';
export const MODE_DROPDOWN = 'dropdown';
type IPickerItemProps = Readonly<{
  label: string;
  value?: number | string | null | undefined;
  color?: ColorValue;
  testID?: string;
}>;
export function PickerItem(props: IPickerItemProps): JSX.Element {
  return asChild(props, () => {
    throw null;
  });
}
type IPickerProps = Readonly<{
  children?: JSX.Element;
  style?: ITextStyleProp | null | undefined;
  selectedValue?: number | string | null | undefined;
  onValueChange?: ((itemValue: string | number, itemIndex: number) => unknown) | null | undefined;
  enabled?: boolean | null | undefined;
  mode?: "dialog" | "dropdown" | null | undefined;
  itemStyle?: ITextStyleProp | null | undefined;
  prompt?: string | null | undefined;
  placeholder?: string | null | undefined;
  testID?: string | null | undefined;
  numberOfLines?: number | null | undefined;
  accessibilityLabel?: string | null | undefined;
}>;
type ISharedPickerProps = IPickerProps & Pick<import("solid-js").ComponentProps<typeof PickerIOS>, string extends keyof import("solid-js").ComponentProps<typeof PickerIOS> ? never : Exclude<keyof IPickerProps, "children" | "ref" | "onValueChange"> & keyof import("solid-js").ComponentProps<typeof PickerIOS>> & Pick<import("solid-js").ComponentProps<typeof PickerMacOS>, string extends keyof import("solid-js").ComponentProps<typeof PickerMacOS> ? never : Exclude<keyof IPickerProps, "children" | "ref" | "onValueChange"> & keyof import("solid-js").ComponentProps<typeof PickerMacOS>> & Pick<import("solid-js").ComponentProps<typeof PickerAndroid>, string extends keyof import("solid-js").ComponentProps<typeof PickerAndroid> ? never : Exclude<keyof IPickerProps, "children" | "ref" | "onValueChange"> & keyof import("solid-js").ComponentProps<typeof PickerAndroid>> & Pick<import("solid-js").ComponentProps<typeof PickerWindows>, string extends keyof import("solid-js").ComponentProps<typeof PickerWindows> ? never : Exclude<keyof IPickerProps, "children" | "ref" | "onValueChange"> & keyof import("solid-js").ComponentProps<typeof PickerWindows>>;

// Kept apart so `Picker` stays readable: one branch per platform
function renderPlatformPicker(
  props: Omit<ISharedPickerProps, "mode" | "children" | "ref">,
  mode: "dialog" | "dropdown" | null,
  children: JSX.Element,
  onAndroidRef: (node: unknown) => void,
) {
  switch (Platform.OS) {
    case 'ios':
      return <PickerIOS {...props} mode={mode}>{children}</PickerIOS>;
    case 'macos':
      return <PickerMacOS {...props} mode={mode}>{children}</PickerMacOS>;
    case 'android':
      return <PickerAndroid ref={onAndroidRef} {...props} mode={mode}>{children}</PickerAndroid>;
    case 'windows':
      return <PickerWindows {...props} mode={mode}>{children}</PickerWindows>;
    default:
      return null;
  }
}

const Picker = (_props: ISharedPickerProps & {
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
  const mode = _props.mode === undefined ? MODE_DIALOG : _props.mode;
  return renderPlatformPicker(props, mode, _props.children, node => {
    pickerRef.current = node;
  });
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
