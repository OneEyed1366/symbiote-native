import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
export interface FeTileProps {
  in?: string;
}
export default class FeTile extends FilterPrimitive<FeTileProps> {
  static displayName = 'FeTile';
  static defaultProps = {
    ...this.defaultPrimitiveProps
  };
  override render() {
    warnUnimplementedFilter();
    return null;
  }
}
