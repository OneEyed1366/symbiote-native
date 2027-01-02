import { codegenNativeComponent } from '@symbiote-native/angular';
import type { ViewProps } from './utils';
import { type NumberProp } from '../../core/lib/extract/types';
import type { UnsafeMixed } from '../../core/fabric/codegenUtils';
interface FilterPrimitiveCommonProps {
  x?: UnsafeMixed<NumberProp>;
  y?: UnsafeMixed<NumberProp>;
  width?: UnsafeMixed<NumberProp>;
  height?: UnsafeMixed<NumberProp>;
  result?: string;
}
export interface NativeProps extends ViewProps, FilterPrimitiveCommonProps {
  nodes?: ReadonlyArray<string>;
}
export default codegenNativeComponent<NativeProps>('RNSVGFeMerge', {
  interfaceOnly: true,
});
