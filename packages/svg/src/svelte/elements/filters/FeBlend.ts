import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { type NativeMethods } from 'react-native';
import {
  extractFeBlend,
  extractFilter,
  extractIn,
} from '../../lib/extract/extractFilter';
import '../../fabric/FeBlendNativeComponent';
import FilterPrimitive from './FilterPrimitive';
type BlendMode = 'normal' | 'multiply' | 'screen' | 'darken' | 'lighten';
export interface FeBlendProps {
  in?: string;
  in2?: string;
  mode?: BlendMode;
}
export class FeBlendElement extends FilterPrimitive<FeBlendProps> {
  static displayName = 'FeBlend';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
    mode: 'normal',
  };
  render() {
    return this.drawn({
      type: 'RNSVGFeBlend',
      props: {
        ref: ref =>
          this.refMethod(ref as (FeBlendElement & NativeMethods) | null),
        ...extractFilter(this.props),
        ...extractIn(this.props),
        ...extractFeBlend(this.props),
      },
    });
  }
}
const FeBlend = keptElement(FeBlendElement);
export default FeBlend;
