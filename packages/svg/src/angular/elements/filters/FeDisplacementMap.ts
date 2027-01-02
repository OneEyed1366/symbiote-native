import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
import { type ChannelSelector } from './types';
export interface FeDisplacementMapProps {
  in?: string;
  in2?: string;
  scale?: NumberProp;
  xChannelSelector?: ChannelSelector;
  yChannelSelector?: ChannelSelector;
}
export class FeDisplacementMapElement extends FilterPrimitive<FeDisplacementMapProps> {
  static displayName = 'FeDisplacementMap';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
@Component({
  selector: 'FeDisplacementMap',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeDisplacementMap extends KeptComponent {
  @Input()
  in?: FeDisplacementMapProps['in'] = undefined;
  @Input()
  in2?: FeDisplacementMapProps['in2'] = undefined;
  @Input()
  scale?: FeDisplacementMapProps['scale'] = undefined;
  @Input()
  xChannelSelector?: FeDisplacementMapProps['xChannelSelector'] = undefined;
  @Input()
  yChannelSelector?: FeDisplacementMapProps['yChannelSelector'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeDisplacementMapElement;
  override readonly Kept = FeDisplacementMap.Kept;
}
export default FeDisplacementMap;
