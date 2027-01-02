import { codegenNativeComponent } from '@symbiote-native/angular';
import type { CodegenTypes } from 'react-native';
import type { IColorValue as ColorValue } from '@symbiote-native/angular';
import type { ViewProps } from './utils';
import type { UnsafeMixed } from '../../core/fabric/codegenUtils';
import { type NumberProp } from '../../core/lib/extract/types';
type HitSlop = Readonly<{
  left?: CodegenTypes.Float;
  top?: CodegenTypes.Float;
  right?: CodegenTypes.Float;
  bottom?: CodegenTypes.Float;
}>;
interface NativeProps extends ViewProps {
  bbWidth?: UnsafeMixed<NumberProp>;
  bbHeight?: UnsafeMixed<NumberProp>;
  minX?: CodegenTypes.Float;
  minY?: CodegenTypes.Float;
  vbWidth?: CodegenTypes.Float;
  vbHeight?: CodegenTypes.Float;
  align?: string;
  meetOrSlice?: CodegenTypes.Int32;
  color?: ColorValue;
  pointerEvents?: string;
  hitSlop?: UnsafeMixed<HitSlop | null | number | undefined>;
}
export default codegenNativeComponent<NativeProps>('RNSVGSvgView', {
  excludedPlatforms: ['android'],
});
