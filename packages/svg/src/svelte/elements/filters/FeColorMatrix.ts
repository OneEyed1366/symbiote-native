import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { type NativeMethods } from 'react-native';
import '../../fabric/FeColorMatrixNativeComponent';
import {
  extractFeColorMatrix,
  extractFilter,
  extractIn,
} from '../../lib/extract/extractFilter';
import {
  type FilterColorMatrixType,
  type NumberArray,
} from '../../../core/lib/extract/types';
import FilterPrimitive from './FilterPrimitive';
export type FeColorMatrixProps = {
  in?: string;
  type?: FilterColorMatrixType;
  values?: NumberArray;
};
export class FeColorMatrixElement extends FilterPrimitive<FeColorMatrixProps> {
  static displayName = 'FeColorMatrix';
  static override defaultProps: ConstructorParameters<typeof FeColorMatrixElement>[0] = {
    ...this.defaultPrimitiveProps,
    type: 'matrix',
    values: '',
  };
  render() {
    return this.drawn({
      type: 'RNSVGFeColorMatrix',
      props: {
        ref: ref =>
          this.refMethod(ref as (FeColorMatrixElement & NativeMethods) | null),
        ...extractFilter(this.props),
        ...extractIn(this.props),
        ...extractFeColorMatrix(this.props),
      },
    });
  }
}
const FeColorMatrix = keptElement(FeColorMatrixElement);
export default FeColorMatrix;
