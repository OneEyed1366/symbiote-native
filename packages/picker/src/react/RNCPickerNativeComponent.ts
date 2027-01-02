'use strict';

import { type IViewBase as ViewProps } from '@symbiote-native/engine/port-runtime';
import type { IColorValue as ColorValue } from '@symbiote-native/react';
import type { IViewProps as NativeViewBase } from '@symbiote-native/react';
import type { HostComponent } from 'react-native';
import type { UnsafeMixed } from 'react-native/Libraries/Types/CodegenTypes';
import type {
  BubblingEventHandler,
  Int32,
} from 'react-native/Libraries/Types/CodegenTypes';
import type { ProcessedColorValue } from 'react-native/Libraries/StyleSheet/processColor';
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
import { codegenNativeCommands } from '@symbiote-native/engine';
type PickerIOSChangeEvent = Readonly<{
  newValue: UnsafeMixed;
  newIndex: Int32;
}>;
type RNCPickerIOSTypeItemType = Readonly<{
  label: UnsafeMixed | null | undefined;
  value: UnsafeMixed | null | undefined;
  textColor: ColorValue | null | undefined;
  testID: string | null | undefined;
}>;
export interface NativeProps extends ViewProps<
  NativeViewBase,
  | 'items'
  | 'selectedIndex'
  | 'selectionColor'
  | 'onChange'
  | 'color'
  | 'textAlign'
  | 'numberOfLines'
  | 'fontSize'
  | 'fontWeight'
  | 'fontStyle'
  | 'fontFamily'
  | 'testID'
  | 'themeVariant'
  | 'fakeProp'
> {
  readonly items: ReadonlyArray<RNCPickerIOSTypeItemType>;
  readonly selectedIndex: Int32;
  readonly selectionColor?: ProcessedColorValue | null | undefined;
  readonly onChange: BubblingEventHandler<PickerIOSChangeEvent>;
  readonly color?: ColorValue;
  readonly textAlign?: string;
  readonly numberOfLines?: Int32;
  readonly fontSize?: Int32;
  readonly fontWeight?: string;
  readonly fontStyle?: string;
  readonly fontFamily?: string;
  readonly testID?: string | null | undefined;
  readonly themeVariant?: string | null | undefined;
  readonly fakeProp?: RNCPickerIOSTypeItemType;
}
type ComponentType = HostComponent<NativeProps>;
interface NativeCommands {
  readonly setNativeSelectedIndex: (
    viewRef: import('@symbiote-native/react').IHostInstance,
    selectedIndex: Int32,
  ) => void;
}
const commands = codegenNativeCommands<NativeCommands>({
  supportedCommands: ['setNativeSelectedIndex'],
});
export { commands as Commands };
export default codegenNativeComponent<NativeProps>('RNCPicker', {
  excludedPlatforms: ['android'],
}) as ComponentType;
