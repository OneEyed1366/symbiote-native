import type { BooleanProp,NumberArray,NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
import type { EdgeMode } from './types';
export interface FeConvolveMatrixProps {
  in?: string;
  order?: NumberArray;
  kernelMatrix?: NumberArray;
  divisor?: NumberProp;
  bias?: NumberProp;
  targetX?: NumberProp;
  targetY?: NumberProp;
  edgeMode?: EdgeMode;
  kernelUnitLength?: NumberArray;
  preserveAlpha?: BooleanProp;
}
export default class FeConvolveMatrix extends FilterPrimitive<FeConvolveMatrixProps> {
  static displayName = 'FeConvolveMatrix';
  static defaultProps = {
    ...this.defaultPrimitiveProps
  };
  override render() {
    warnUnimplementedFilter();
    return null;
  }
}
