import { keptElement } from '@symbiote-native/solid/port-runtime';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import FilterPrimitive from './FilterPrimitive';
import { warnUnimplementedFilter } from '../../../core/lib/util';
export interface FeComponentTransferProps {
  in?: string;
  children?: JSX.Element | Array<JSX.Element>;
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
