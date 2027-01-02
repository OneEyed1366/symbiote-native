import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { type NumberArray } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
export interface FeMorphologyProps {
  in?: string;
  operator?: 'erode' | 'dilate';
  radius?: NumberArray;
}
export class FeMorphologyElement extends FilterPrimitive<FeMorphologyProps> {
  static displayName = 'FeMorphology';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
@Component({
  selector: 'FeMorphology',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeMorphology extends KeptComponent {
  @Input()
  in?: FeMorphologyProps['in'] = undefined;
  @Input()
  operator?: FeMorphologyProps['operator'] = undefined;
  @Input()
  radius?: FeMorphologyProps['radius'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeMorphologyElement;
  override readonly Kept = FeMorphology.Kept;
}
export default FeMorphology;
