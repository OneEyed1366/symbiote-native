'use strict';

import * as React from 'react';
import { Platform } from "@symbiote-native/react";
import PickerAndroid from './PickerAndroid';
import PickerIOS from './PickerIOS';
import PickerWindows from './PickerWindows';
import PickerMacOS from './PickerMacOS';
type TextStyleProp = import("react-native").StyleProp<import("react-native").TextStyle>;
import type { IColorValue as ColorValue } from "@symbiote-native/react";
import type { ReactNode as Node } from 'react';
const MODE_DIALOG = 'dialog';
const MODE_DROPDOWN = 'dropdown';
type PickerItemProps = Readonly<{
  label: string;
  value?: number | string | null | undefined;
  color?: ColorValue;
  testID?: string;
}>;
class PickerItem extends React.Component<PickerItemProps> {
  render(): React.ReactNode {
    throw null;
  }
}
type PickerProps = Readonly<{
  children?: Node;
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
class Picker extends React.Component<PickerProps & Pick<import("react").ComponentProps<typeof PickerIOS>, string extends keyof import("react").ComponentProps<typeof PickerIOS> ? never : Exclude<keyof PickerProps, "children" | "ref"> & keyof import("react").ComponentProps<typeof PickerIOS>> & Pick<import("react").ComponentProps<typeof PickerMacOS>, string extends keyof import("react").ComponentProps<typeof PickerMacOS> ? never : Exclude<keyof PickerProps, "children" | "ref"> & keyof import("react").ComponentProps<typeof PickerMacOS>> & Pick<import("react").ComponentProps<typeof PickerAndroid>, string extends keyof import("react").ComponentProps<typeof PickerAndroid> ? never : Exclude<keyof PickerProps, "children" | "ref"> & keyof import("react").ComponentProps<typeof PickerAndroid>> & Pick<import("react").ComponentProps<typeof PickerWindows>, string extends keyof import("react").ComponentProps<typeof PickerWindows> ? never : Exclude<keyof PickerProps, "children" | "ref"> & keyof import("react").ComponentProps<typeof PickerWindows>>> {
  pickerRef = React.createRef<import("react").ComponentRef<typeof PickerAndroid>>();
  static MODE_DIALOG: typeof MODE_DIALOG = MODE_DIALOG;
  static MODE_DROPDOWN: typeof MODE_DROPDOWN = MODE_DROPDOWN;
  static Item: typeof PickerItem = PickerItem;
  static defaultProps: PickerProps = {
    mode: MODE_DIALOG
  };
  blur: () => void = () => {
    _invokePlatformRef(this.pickerRef.current, "blur");
  };
  focus: () => void = () => {
    _invokePlatformRef(this.pickerRef.current, "focus");
  };
  render(): React.ReactNode {
    if (Platform.OS === 'ios') {
      return <PickerIOS {...this.props}>{this.props.children}</PickerIOS>;
    } else if (Platform.OS === 'macos') {
      return <PickerMacOS {...this.props}>{this.props.children}</PickerMacOS>;
    } else if (Platform.OS === 'android') {
      return <PickerAndroid ref={this.pickerRef} {...this.props}>
          {this.props.children}
        </PickerAndroid>;
    } else if (Platform.OS === 'windows') {
      return <PickerWindows {...this.props}>{this.props.children}</PickerWindows>;
    } else {
      return null;
    }
  }
}
export default Picker;
function _invokePlatformRef(node: unknown, key: string) {
  if (node == null) return;
  if (typeof node !== 'object' && typeof node !== 'function') throw new TypeError(key);
  const method: unknown = Reflect.get(node, key);
  if (typeof method !== 'function') throw new TypeError(key);
  Reflect.apply(method, node, []);
}
