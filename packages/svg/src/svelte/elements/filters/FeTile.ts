import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
export interface FeTileProps {
  in?: string;
}
export class FeTileElement extends FilterPrimitive<FeTileProps> {
  static displayName = 'FeTile';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
const FeTile = keptElement(FeTileElement);
export default FeTile;
