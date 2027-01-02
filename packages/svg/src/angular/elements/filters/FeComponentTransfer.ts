import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, TemplateRef } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import FilterPrimitive from './FilterPrimitive';
import { warnUnimplementedFilter } from '../../../core/lib/util';
export interface FeComponentTransferProps {
  in?: string;
  children?:
    | TemplateRef<unknown>
    | {
        type: string | object;
        props: object;
        children?: unknown;
      }
    | Array<
        | TemplateRef<unknown>
        | {
            type: string | object;
            props: object;
            children?: unknown;
          }
      >;
}
export class FeComponentTransferElement extends FilterPrimitive<FeComponentTransferProps> {
  static displayName = 'FeComponentTransfer';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
@Component({
  selector: 'FeComponentTransfer',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeComponentTransfer extends KeptComponent {
  @Input()
  in?: FeComponentTransferProps['in'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeComponentTransferElement;
  override readonly Kept = FeComponentTransfer.Kept;
}
export default FeComponentTransfer;
