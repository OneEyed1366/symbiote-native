import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { type NumberArray, type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
export interface FeSpecularLightingProps {
  in?: string;
  surfaceScale?: NumberProp;
  specularConstant?: NumberProp;
  specularExponent?: NumberProp;
  kernelUnitLength?: NumberArray;
}
export class FeSpecularLightingElement extends FilterPrimitive<FeSpecularLightingProps> {
  static displayName = 'FeSpecularLighting';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
@Component({
  selector: 'FeSpecularLighting',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeSpecularLighting extends KeptComponent {
  @Input()
  in?: FeSpecularLightingProps['in'] = undefined;
  @Input()
  surfaceScale?: FeSpecularLightingProps['surfaceScale'] = undefined;
  @Input()
  specularConstant?: FeSpecularLightingProps['specularConstant'] = undefined;
  @Input()
  specularExponent?: FeSpecularLightingProps['specularExponent'] = undefined;
  @Input()
  kernelUnitLength?: FeSpecularLightingProps['kernelUnitLength'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeSpecularLightingElement;
  override readonly Kept = FeSpecularLighting.Kept;
}
export default FeSpecularLighting;
