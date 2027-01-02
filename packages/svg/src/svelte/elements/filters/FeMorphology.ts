import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { type NumberArray } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
export interface FeMorphologyProps {
  in?: string;
  operator?: 'erode' | 'dilate';
  radius?: NumberArray;
}
export class FeMorphologyElement extends FilterPrimitive<FeMorphologyProps> {
  static displayName = 'FeMorphology';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
const FeMorphology = keptElement(FeMorphologyElement);
export default FeMorphology;
