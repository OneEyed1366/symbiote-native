import type { CodegenTypes } from 'react-native';
import type { IColorValue as ColorValue } from '@symbiote-native/angular';
import { codegenNativeComponent } from '@symbiote-native/angular';
import type { NumberProp } from '../../core/lib/extract/types';
import type { UnsafeMixed } from '../../core/fabric/codegenUtils';
import type { ViewProps } from './utils';
interface FilterPrimitiveCommonProps {
  x?: UnsafeMixed<NumberProp>;
  y?: UnsafeMixed<NumberProp>;
  width?: UnsafeMixed<NumberProp>;
  height?: UnsafeMixed<NumberProp>;
  result?: string;
}
type ColorStruct = Readonly<{
  type?: CodegenTypes.WithDefault<CodegenTypes.Int32, -1>;
  payload?: ColorValue;
  brushRef?: string;
}>;
export interface NativeProps extends ViewProps, FilterPrimitiveCommonProps {
  floodColor?: UnsafeMixed<ColorValue | ColorStruct>;
  floodOpacity?: CodegenTypes.WithDefault<CodegenTypes.Float, 1.0>;
}
export default codegenNativeComponent<NativeProps>('RNSVGFeFlood', {
  interfaceOnly: true,
});
