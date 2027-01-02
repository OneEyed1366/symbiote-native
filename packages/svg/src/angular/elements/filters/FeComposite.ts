import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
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
@Component({
  selector: 'FeComposite',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeComposite extends KeptComponent {
  @Input()
  in?: FeCompositeProps['in'] = undefined;
  @Input()
  in2?: FeCompositeProps['in2'] = undefined;
  @Input()
  operator?: FeCompositeProps['operator'] = undefined;
  @Input()
  k1?: FeCompositeProps['k1'] = undefined;
  @Input()
  k2?: FeCompositeProps['k2'] = undefined;
  @Input()
  k3?: FeCompositeProps['k3'] = undefined;
  @Input()
  k4?: FeCompositeProps['k4'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeCompositeElement;
  override readonly Kept = FeComposite.Kept;
}
export default FeComposite;
