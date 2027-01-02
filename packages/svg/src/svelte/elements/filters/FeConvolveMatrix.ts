import { keptElement } from '@symbiote-native/svelte/port-runtime';
import {
  type BooleanProp,
  type NumberArray,
  type NumberProp,
} from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
import { type EdgeMode } from './types';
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
export class FeConvolveMatrixElement extends FilterPrimitive<FeConvolveMatrixProps> {
  static displayName = 'FeConvolveMatrix';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
const FeConvolveMatrix = keptElement(FeConvolveMatrixElement);
export default FeConvolveMatrix;
