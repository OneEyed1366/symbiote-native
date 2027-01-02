import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { type NumberArray, type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
export interface FeDiffuseLightingProps {
  in?: string;
  surfaceScale?: NumberProp;
  diffuseConstant?: NumberProp;
  kernelUnitLength?: NumberArray;
}
export class FeDiffuseLightingElement extends FilterPrimitive<FeDiffuseLightingProps> {
  static displayName = 'FeDiffuseLighting';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
@Component({
  selector: 'FeDiffuseLighting',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeDiffuseLighting extends KeptComponent {
  @Input()
  in?: FeDiffuseLightingProps['in'] = undefined;
  @Input()
  surfaceScale?: FeDiffuseLightingProps['surfaceScale'] = undefined;
  @Input()
  diffuseConstant?: FeDiffuseLightingProps['diffuseConstant'] = undefined;
  @Input()
  kernelUnitLength?: FeDiffuseLightingProps['kernelUnitLength'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeDiffuseLightingElement;
  override readonly Kept = FeDiffuseLighting.Kept;
}
export default FeDiffuseLighting;
