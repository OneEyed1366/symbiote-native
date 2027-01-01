import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { type NumberArray, type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
export interface FeDiffuseLightingProps {
  in?: string;
  surfaceScale?: NumberProp;
  diffuseConstant?: NumberProp;
  kernelUnitLength?: NumberArray;
}
export class FeDiffuseLightingElement extends FilterPrimitive<FeDiffuseLightingProps> {
  static displayName = 'FeDiffuseLighting';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
const FeDiffuseLighting = keptElement(FeDiffuseLightingElement);
export default FeDiffuseLighting;
