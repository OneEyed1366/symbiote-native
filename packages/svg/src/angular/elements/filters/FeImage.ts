import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
export interface FeImageProps {
  href?: string;
  preserveAspectRatio?: string;
  crossOrigin?: 'anonymous' | 'use-credentials' | '';
}
export class FeImageElement extends FilterPrimitive<FeImageProps> {
  static displayName = 'FeImage';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
@Component({
  selector: 'FeImage',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeImage extends KeptComponent {
  @Input()
  href?: FeImageProps['href'] = undefined;
  @Input()
  preserveAspectRatio?: FeImageProps['preserveAspectRatio'] = undefined;
  @Input()
  crossOrigin?: FeImageProps['crossOrigin'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeImageElement;
  override readonly Kept = FeImage.Kept;
}
export default FeImage;
