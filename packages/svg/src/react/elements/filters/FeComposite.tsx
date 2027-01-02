import { createElement } from "react";
import { type NativeMethods } from 'react-native';
import '../../fabric/FeCompositeNativeComponent';
const RNSVGFeComposite = "RNSVGFeComposite";
import { extractFeComposite, extractFilter } from '../../lib/extract/extractFilter';
import type { NumberProp } from '../../../core/lib/extract/types';
import FilterPrimitive from './FilterPrimitive';
type FeCompositeOperator = 'over' | 'in' | 'out' | 'atop' | 'xor' | 'arithmetic';
export interface FeCompositeProps {
  in?: string;
  in2?: string;
  operator?: FeCompositeOperator;
  k1?: NumberProp;
  k2?: NumberProp;
  k3?: NumberProp;
  k4?: NumberProp;
}
export default class FeComposite extends FilterPrimitive<FeCompositeProps> {
  static displayName = 'FeComposite';
  static defaultProps = {
    ...this.defaultPrimitiveProps,
    k1: 0,
    k2: 0,
    k3: 0,
    k4: 0
  };
  override render(): import("react").ReactElement<Record<string, unknown>> {
    return createElement<Record<string, unknown>>(RNSVGFeComposite, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (FeComposite & NativeMethods) | null),
      ...extractFilter(this.props),
      ...extractFeComposite(this.props)
    });
  }
}
