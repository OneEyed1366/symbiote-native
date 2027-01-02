import { keptElement } from '@symbiote-native/svelte/port-runtime';
import type { Snippet } from 'svelte';
import FilterPrimitive from './FilterPrimitive';
import { warnUnimplementedFilter } from '../../../core/lib/util';
export interface FeComponentTransferProps {
  in?: string;
  children?:
    | Snippet
    | {
        type: string | object;
        props: object;
        children?: unknown;
      }
    | Array<
        | Snippet
        | {
            type: string | object;
            props: object;
            children?: unknown;
          }
      >;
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
