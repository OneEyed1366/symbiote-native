import type { NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
import type { ChannelSelector } from './types';
export interface FeDisplacementMapProps {
  in?: string;
  in2?: string;
  scale?: NumberProp;
  xChannelSelector?: ChannelSelector;
  yChannelSelector?: ChannelSelector;
}
export default class FeDisplacementMap extends FilterPrimitive<FeDisplacementMapProps> {
  static displayName = 'FeDisplacementMap';
  static defaultProps = {
    ...this.defaultPrimitiveProps
  };
  override render() {
    warnUnimplementedFilter();
    return null;
  }
}
