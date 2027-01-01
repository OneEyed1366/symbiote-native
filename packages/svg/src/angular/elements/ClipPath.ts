import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, TemplateRef } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { extract } from '../lib/extract/extractProps';
import Shape from './Shape';
import '../fabric/ClipPathNativeComponent';
export interface ClipPathProps {
  children?:
    | TemplateRef<unknown>
    | {
        type: string | object;
        props: object;
        children?: unknown;
      }
    | (
        | TemplateRef<unknown>
        | {
            type: string | object;
            props: object;
            children?: unknown;
          }
      )[]
    | undefined;
  id?: string;
}
export class ClipPathElement extends Shape<ClipPathProps> {
  static displayName = 'ClipPath';
  render() {
    const { props } = this;
    return this.drawn({
      type: 'RNSVGClipPath',
      props: {
        ref: this.refMethod,
        ...extract(this, props),
      },
      children: props.children,
    });
  }
}
@Component({
  selector: 'ClipPath',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class ClipPath extends KeptComponent {
  @Input()
  id?: ClipPathProps['id'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = ClipPathElement;
  override readonly Kept = ClipPath.Kept;
}
export default ClipPath;
