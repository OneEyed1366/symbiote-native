import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { type NumberArray, type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
export interface FeSpecularLightingProps {
  in?: string;
  surfaceScale?: NumberProp;
  specularConstant?: NumberProp;
  specularExponent?: NumberProp;
  kernelUnitLength?: NumberArray;
}
export class FeSpecularLightingElement extends FilterPrimitive<FeSpecularLightingProps> {
  static displayName = 'FeSpecularLighting';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
const FeSpecularLighting = keptElement(FeSpecularLightingElement);
export default FeSpecularLighting;
