import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, TemplateRef } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import extractViewBox from '../../core/lib/extract/extractViewBox';
import Shape from './Shape';
import '../fabric/SymbolNativeComponent';
import type { NumberProp } from '../../core/lib/extract/types';
import type { NativeMethods } from 'react-native';
export interface SymbolProps {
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
  viewBox?: string;
  preserveAspectRatio?: string;
  opacity?: NumberProp;
}
export class SymbolElement extends Shape<SymbolProps> {
  static displayName = 'Symbol';
  render() {
    const { props } = this;
    const { id, children } = props;
    const symbolProps = {
      name: id,
    };
    return this.drawn({
      type: 'RNSVGSymbol',
      props: {
        ref: ref => this.refMethod(ref as Shape<SymbolProps> & NativeMethods),
        ...symbolProps,
        ...extractViewBox(props),
      },
      children: children,
    });
  }
}
@Component({
  selector: 'Symbol',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class Symbol extends KeptComponent {
  @Input()
  id?: SymbolProps['id'] = undefined;
  @Input()
  viewBox?: SymbolProps['viewBox'] = undefined;
  @Input()
  preserveAspectRatio?: SymbolProps['preserveAspectRatio'] = undefined;
  @Input()
  opacity?: SymbolProps['opacity'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = SymbolElement;
  override readonly Kept = Symbol.Kept;
}
export default Symbol;
