import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { type NativeMethods } from 'react-native';
import '../../fabric/FeOffsetNativeComponent';
import { extractFilter, extractIn } from '../../lib/extract/extractFilter';
import { type NumberProp } from '../../../core/lib/extract/types';
import FilterPrimitive from './FilterPrimitive';
export interface FeOffsetProps {
  in?: string;
  dx?: NumberProp;
  dy?: NumberProp;
}
export class FeOffsetElement extends FilterPrimitive<FeOffsetProps> {
  static displayName = 'FeOffset';
  static override defaultProps: ConstructorParameters<typeof FeOffsetElement>[0] = {
    ...this.defaultPrimitiveProps,
    dx: 0,
    dy: 0,
  };
  render() {
    return this.drawn({
      type: 'RNSVGFeOffset',
      props: {
        ref: ref =>
          this.refMethod(ref as (FeOffsetElement & NativeMethods) | null),
        ...this.props,
        ...extractFilter(this.props),
        ...extractIn(this.props),
      },
    });
  }
}
const FeOffset = keptElement(FeOffsetElement);
export default FeOffset;
