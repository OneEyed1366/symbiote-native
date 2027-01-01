import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { type NumberArray, type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
export interface FeTurbulenceProps {
  baseFrequency?: NumberArray;
  numOctaves?: NumberProp;
  seed?: NumberProp;
  stitchTiles?: 'stitch' | 'noStitch';
  type?: 'fractalNoise' | 'turbulence';
}
export class FeTurbulenceElement extends FilterPrimitive<FeTurbulenceProps> {
  static displayName = 'FeTurbulence';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
@Component({
  selector: 'FeTurbulence',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeTurbulence extends KeptComponent {
  @Input()
  baseFrequency?: FeTurbulenceProps['baseFrequency'] = undefined;
  @Input()
  numOctaves?: FeTurbulenceProps['numOctaves'] = undefined;
  @Input()
  seed?: FeTurbulenceProps['seed'] = undefined;
  @Input()
  stitchTiles?: FeTurbulenceProps['stitchTiles'] = undefined;
  @Input()
  type?: FeTurbulenceProps['type'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeTurbulenceElement;
  override readonly Kept = FeTurbulence.Kept;
}
export default FeTurbulence;
