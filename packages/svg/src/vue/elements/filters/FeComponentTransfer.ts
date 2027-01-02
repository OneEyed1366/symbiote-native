import { keptElement } from '@symbiote-native/vue/port-runtime';
import type { VNode } from '@vue/runtime-core';
import FilterPrimitive from './FilterPrimitive';
import { warnUnimplementedFilter } from '../../../core/lib/util';
export interface FeComponentTransferProps {
  in?: string;
  children?: VNode | Array<VNode>;
}
export class FeComponentTransferElement extends FilterPrimitive<FeComponentTransferProps> {
  static displayName = 'FeComponentTransfer';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
const FeComponentTransfer = keptElement(FeComponentTransferElement);
export default FeComponentTransfer;
