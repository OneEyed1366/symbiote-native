import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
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
@Component({
  selector: 'FeColorMatrix',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeColorMatrix extends KeptComponent {
  @Input()
  in?: FeColorMatrixProps['in'] = undefined;
  @Input()
  type?: FeColorMatrixProps['type'] = undefined;
  @Input()
  values?: FeColorMatrixProps['values'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeColorMatrixElement;
  override readonly Kept = FeColorMatrix.Kept;
}
export default FeColorMatrix;
