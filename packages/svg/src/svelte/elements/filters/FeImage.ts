import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
export interface FeImageProps {
  href?: string;
  preserveAspectRatio?: string;
  crossOrigin?: 'anonymous' | 'use-credentials' | '';
}
export class FeImageElement extends FilterPrimitive<FeImageProps> {
  static displayName = 'FeImage';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
const FeImage = keptElement(FeImageElement);
export default FeImage;
