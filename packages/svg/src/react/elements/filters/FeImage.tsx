import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
export interface FeImageProps {
  href?: string;
  preserveAspectRatio?: string;
  crossOrigin?: 'anonymous' | 'use-credentials' | '';
}
export default class FeImage extends FilterPrimitive<FeImageProps> {
  static displayName = 'FeImage';
  static defaultProps = {
    ...this.defaultPrimitiveProps
  };
  override render() {
    warnUnimplementedFilter();
    return null;
  }
}
