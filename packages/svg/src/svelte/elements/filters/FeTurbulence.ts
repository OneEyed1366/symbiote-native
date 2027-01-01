import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { type NumberArray, type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
export interface FeTurbulenceProps {
  baseFrequency?: NumberArray;
  numOctaves?: NumberProp;
  seed?: NumberProp;
  stitchTiles?: 'stitch' | 'noStitch';
  type?: 'fractalNoise' | 'turbulence';
}
export class FeTurbulenceElement extends FilterPrimitive<FeTurbulenceProps> {
  static displayName = 'FeTurbulence';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
const FeTurbulence = keptElement(FeTurbulenceElement);
export default FeTurbulence;
