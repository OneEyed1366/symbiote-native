import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, NO_ERRORS_SCHEMA, TemplateRef } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { withoutXY } from '../lib/extract/extractProps';
import type { NumberProp } from '../../core/lib/extract/types';
import G from './G';
import { GElement } from './G';
import '../fabric/ForeignObjectNativeComponent';
import type { NativeMethods } from 'react-native';
export interface ForeignObjectProps {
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
  x?: NumberProp;
  y?: NumberProp;
  width?: NumberProp;
  height?: NumberProp;
}
export class ForeignObjectElement extends GElement<ForeignObjectProps> {
  static override displayName = 'ForeignObject';
  static override defaultProps = {
    x: '0%',
    y: '0%',
    width: '100%',
    height: '100%',
  };
  override render() {
    const { props } = this;
    const { x, y, width, height, children } = props;
    const foreignObjectProps = {
      x,
      y,
      width,
      height,
    };
    return this.drawn({
      type: 'RNSVGForeignObject',
      props: {
        ref: ref =>
          this.refMethod(ref as (ForeignObjectElement & NativeMethods) | null),
        ...withoutXY(this, props),
        ...foreignObjectProps,
      },
      children: children,
    });
  }
}
@Component({
  selector: 'ForeignObject',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class ForeignObject extends G {
  static override readonly Kept: KeptComponent['Kept'] = ForeignObjectElement;
  override readonly Kept = ForeignObject.Kept;
}
export default ForeignObject;
