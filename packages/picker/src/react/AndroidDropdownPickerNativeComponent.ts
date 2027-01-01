'use strict';

import { type IViewBase as ViewProps } from '@symbiote-native/engine/port-runtime';
import type { IColorValue as ColorValue } from '@symbiote-native/react';
import type { IViewProps as NativeViewBase } from '@symbiote-native/react';
import type { HostComponent } from 'react-native';
import type {
  BubblingEventHandler,
  Double,
  Int32,
} from 'react-native/Libraries/Types/CodegenTypes';
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
import { codegenNativeCommands } from '@symbiote-native/engine';
export type PickerAndroidChangeEvent = Readonly<{
  position: Int32;
}>;
export type PickerItemStyle = Readonly<{
  backgroundColor?: ColorValue | null | undefined;
  color?: ColorValue | null | undefined;
  fontSize?: Double | null | undefined;
  fontFamily?: string | null | undefined;
}>;
export type PickerItem = Readonly<{
  label: string;
  value: string | null | undefined;
  color?: ColorValue;
  fontFamily: string | null | undefined;
  enabled?: boolean | null | undefined;
  style?: PickerItemStyle | null | undefined;
}>;
interface NativeProps extends ViewProps<
  NativeViewBase,
  | 'items'
  | 'color'
  | 'prompt'
  | 'enabled'
  | 'selected'
  | 'backgroundColor'
  | 'dropdownIconColor'
  | 'dropdownIconRippleColor'
  | 'numberOfLines'
  | 'onSelect'
  | 'onFocus'
  | 'onBlur'
> {
  readonly items: ReadonlyArray<PickerItem>;
  readonly color?: ColorValue;
  readonly prompt?: string | null | undefined;
  readonly enabled?: boolean | null | undefined;
  readonly selected: Int32;
  readonly backgroundColor?: Int32;
  readonly dropdownIconColor?: Int32;
  readonly dropdownIconRippleColor?: Int32;
  readonly numberOfLines?: Int32 | null | undefined;
  readonly onSelect?: BubblingEventHandler<
    PickerAndroidChangeEvent,
    'topSelect'
  >;
  readonly onFocus?: BubblingEventHandler<null, 'topFocus'>;
  readonly onBlur?: BubblingEventHandler<null, 'topBlur'>;
}
type ComponentType = HostComponent<NativeProps>;
interface NativeCommands {
  readonly focus: (
    viewRef: import('@symbiote-native/react').IHostInstance,
  ) => void;
  readonly blur: (
    viewRef: import('@symbiote-native/react').IHostInstance,
  ) => void;
  readonly setNativeSelected: (
    viewRef: import('@symbiote-native/react').IHostInstance,
    selected: Int32,
  ) => void;
}
const commands = codegenNativeCommands<NativeCommands>({
  supportedCommands: ['focus', 'blur', 'setNativeSelected'],
});
export { commands as Commands };
export default codegenNativeComponent<NativeProps>('RNCAndroidDropdownPicker', {
  excludedPlatforms: ['iOS'],
  interfaceOnly: true,
}) as ComponentType;
