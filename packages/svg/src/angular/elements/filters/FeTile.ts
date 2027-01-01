import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
export interface FeTileProps {
  in?: string;
}
export class FeTileElement extends FilterPrimitive<FeTileProps> {
  static displayName = 'FeTile';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
@Component({
  selector: 'FeTile',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeTile extends KeptComponent {
  @Input()
  in?: FeTileProps['in'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeTileElement;
  override readonly Kept = FeTile.Kept;
}
export default FeTile;
