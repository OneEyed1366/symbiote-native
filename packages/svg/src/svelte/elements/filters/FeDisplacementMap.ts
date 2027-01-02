import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
import { type ChannelSelector } from './types';
export interface FeDisplacementMapProps {
  in?: string;
  in2?: string;
  scale?: NumberProp;
  xChannelSelector?: ChannelSelector;
  yChannelSelector?: ChannelSelector;
}
export class FeDisplacementMapElement extends FilterPrimitive<FeDisplacementMapProps> {
  static displayName = 'FeDisplacementMap';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
const FeDisplacementMap = keptElement(FeDisplacementMapElement);
export default FeDisplacementMap;
