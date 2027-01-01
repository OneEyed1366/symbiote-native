import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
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
@Component({
  selector: 'FeBlend',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeBlend extends KeptComponent {
  @Input()
  in?: FeBlendProps['in'] = undefined;
  @Input()
  in2?: FeBlendProps['in2'] = undefined;
  @Input()
  mode?: FeBlendProps['mode'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeBlendElement;
  override readonly Kept = FeBlend.Kept;
}
export default FeBlend;
