import { codegenNativeComponent } from '@symbiote-native/angular';
import type { CodegenTypes } from 'react-native';
import { type NumberProp } from '../../core/lib/extract/types';
import type { UnsafeMixed } from '../../core/fabric/codegenUtils';
import type { ViewProps } from './utils';
type Units = 'userSpaceOnUse' | 'objectBoundingBox';
interface NativeProps extends ViewProps {
  name?: string;
  x?: UnsafeMixed<NumberProp>;
  y?: UnsafeMixed<NumberProp>;
  height?: UnsafeMixed<NumberProp>;
  width?: UnsafeMixed<NumberProp>;
  filterUnits?: CodegenTypes.WithDefault<Units, 'objectBoundingBox'>;
  primitiveUnits?: CodegenTypes.WithDefault<Units, 'userSpaceOnUse'>;
}
export default codegenNativeComponent<NativeProps>('RNSVGFilter', {
  interfaceOnly: true,
});
