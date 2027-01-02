import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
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
@Component({
  selector: 'FeOffset',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeOffset extends KeptComponent {
  @Input()
  in?: FeOffsetProps['in'] = undefined;
  @Input()
  dx?: FeOffsetProps['dx'] = undefined;
  @Input()
  dy?: FeOffsetProps['dy'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeOffsetElement;
  override readonly Kept = FeOffset.Kept;
}
export default FeOffset;
