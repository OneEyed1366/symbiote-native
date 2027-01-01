import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { type NativeMethods } from 'react-native';
import '../../fabric/FeGaussianBlurNativeComponent';
import {
  extractFeGaussianBlur,
  extractFilter,
  extractIn,
} from '../../lib/extract/extractFilter';
import { type FilterEdgeMode, type NumberArray } from '../../../core/lib/extract/types';
import FilterPrimitive from './FilterPrimitive';
export interface FeGaussianBlurProps {
  in?: string;
  stdDeviation?: NumberArray;
  edgeMode?: FilterEdgeMode;
}
export class FeGaussianBlurElement extends FilterPrimitive<FeGaussianBlurProps> {
  static displayName = 'FeGaussianBlur';
  static override defaultProps: ConstructorParameters<typeof FeGaussianBlurElement>[0] =
    {
      ...this.defaultPrimitiveProps,
      stdDeviation: 0,
      edgeMode: 'none',
    };
  render() {
    return this.drawn({
      type: 'RNSVGFeGaussianBlur',
      props: {
        ref: ref =>
          this.refMethod(ref as (FeGaussianBlurElement & NativeMethods) | null),
        ...extractFilter(this.props),
        ...extractIn(this.props),
        ...extractFeGaussianBlur(this.props),
      },
    });
  }
}
const FeGaussianBlur = keptElement(FeGaussianBlurElement);
export default FeGaussianBlur;
