import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { type NativeMethods } from 'react-native';
import '../../fabric/FeCompositeNativeComponent';
import {
  extractFeComposite,
  extractFilter,
} from '../../lib/extract/extractFilter';
import { type NumberProp } from '../../../core/lib/extract/types';
import FilterPrimitive from './FilterPrimitive';
type FeCompositeOperator =
  'over' | 'in' | 'out' | 'atop' | 'xor' | 'arithmetic';
export interface FeCompositeProps {
  in?: string;
  in2?: string;
  operator?: FeCompositeOperator;
  k1?: NumberProp;
  k2?: NumberProp;
  k3?: NumberProp;
  k4?: NumberProp;
}
export class FeCompositeElement extends FilterPrimitive<FeCompositeProps> {
  static displayName = 'FeComposite';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
    k1: 0,
    k2: 0,
    k3: 0,
    k4: 0,
  };
  render() {
    return this.drawn({
      type: 'RNSVGFeComposite',
      props: {
        ref: ref =>
          this.refMethod(ref as (FeCompositeElement & NativeMethods) | null),
        ...extractFilter(this.props),
        ...extractFeComposite(this.props),
      },
    });
  }
}
const FeComposite = keptElement(FeCompositeElement);
export default FeComposite;
