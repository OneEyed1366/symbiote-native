import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, NO_ERRORS_SCHEMA, TemplateRef } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { type NativeMethods } from 'react-native';
import '../../fabric/FeMergeNativeComponent';
import { extractFeMerge, extractFilter } from '../../lib/extract/extractFilter';
import FilterPrimitive from './FilterPrimitive';
export interface FeMergeProps {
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
export class FeMergeElement extends FilterPrimitive<FeMergeProps> {
  static displayName = 'FeMerge';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    return this.drawn({
      type: 'RNSVGFeMerge',
      props: {
        ref: ref =>
          this.refMethod(ref as (FeMergeElement & NativeMethods) | null),
        ...extractFilter(this.props),
        ...extractFeMerge(this.props, this),
      },
    });
  }
}
@Component({
  selector: 'FeMerge',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeMerge extends KeptComponent {
  static readonly Kept: KeptComponent['Kept'] = FeMergeElement;
  override readonly Kept = FeMerge.Kept;
}
export default FeMerge;
