import { keptElement } from '@symbiote-native/svelte/port-runtime';
import type { Snippet } from 'svelte';
import { type NativeMethods } from 'react-native';
import '../../fabric/FeMergeNativeComponent';
import { extractFeMerge, extractFilter } from '../../lib/extract/extractFilter';
import FilterPrimitive from './FilterPrimitive';
export interface FeMergeProps {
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
export class FeMergeElement extends FilterPrimitive<FeMergeProps> {
  static displayName = 'FeMerge';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    return this.drawn({
      type: 'RNSVGFeMerge',
      props: {
        ref: ref =>
          this.refMethod(ref as (FeMergeElement & NativeMethods) | null),
        ...extractFilter(this.props),
        ...extractFeMerge(this.props, this),
      },
    });
  }
}
const FeMerge = keptElement(FeMergeElement);
export default FeMerge;
