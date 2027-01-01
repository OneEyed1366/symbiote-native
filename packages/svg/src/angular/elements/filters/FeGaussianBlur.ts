import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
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
@Component({
  selector: 'FeGaussianBlur',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeGaussianBlur extends KeptComponent {
  @Input()
  in?: FeGaussianBlurProps['in'] = undefined;
  @Input()
  stdDeviation?: FeGaussianBlurProps['stdDeviation'] = undefined;
  @Input()
  edgeMode?: FeGaussianBlurProps['edgeMode'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeGaussianBlurElement;
  override readonly Kept = FeGaussianBlur.Kept;
}
export default FeGaussianBlur;
