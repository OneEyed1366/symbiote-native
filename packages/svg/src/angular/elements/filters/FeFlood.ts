import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { type NativeMethods } from 'react-native';
import type { IColorValue as ColorValue } from '@symbiote-native/angular';
import '../../fabric/FeFloodNativeComponent';
import extractFeFlood, { extractFilter } from '../../lib/extract/extractFilter';
import { type NumberProp } from '../../../core/lib/extract/types';
import FilterPrimitive from './FilterPrimitive';
export interface FeFloodProps {
  in?: string;
  floodColor?: ColorValue;
  floodOpacity?: NumberProp;
}
export class FeFloodElement extends FilterPrimitive<FeFloodProps> {
  static displayName = 'FeFlood';
  static override defaultProps: ConstructorParameters<typeof FeFloodElement>[0] = {
    ...this.defaultPrimitiveProps,
    floodColor: 'black',
    floodOpacity: 1,
  };
  render() {
    return this.drawn({
      type: 'RNSVGFeFlood',
      props: {
        ref: ref =>
          this.refMethod(ref as (FeFloodElement & NativeMethods) | null),
        ...extractFilter(this.props),
        ...extractFeFlood(this.props),
      },
    });
  }
}
@Component({
  selector: 'FeFlood',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeFlood extends KeptComponent {
  @Input()
  in?: FeFloodProps['in'] = undefined;
  @Input()
  floodColor?: FeFloodProps['floodColor'] = undefined;
  @Input()
  floodOpacity?: FeFloodProps['floodOpacity'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeFloodElement;
  override readonly Kept = FeFlood.Kept;
}
export default FeFlood;
