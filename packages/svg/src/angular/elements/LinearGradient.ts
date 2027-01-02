import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, TemplateRef } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import extractGradient from '../lib/extract/extractGradient';
import type { NumberProp, TransformProps, Units } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/LinearGradientNativeComponent';
import type { NativeMethods } from 'react-native';
export interface LinearGradientProps {
  children?: (
    | TemplateRef<unknown>
    | {
        type: string | object;
        props: object;
        children?: unknown;
      }
  )[];
  x1?: NumberProp;
  x2?: NumberProp;
  y1?: NumberProp;
  y2?: NumberProp;
  gradientUnits?: Units;
  gradientTransform?: TransformProps['transform'];
  id?: string;
}
export class LinearGradientElement extends Shape<LinearGradientProps> {
  static displayName = 'LinearGradient';
  static override defaultProps = {
    x1: '0%',
    y1: '0%',
    x2: '100%',
    y2: '0%',
  };
  render() {
    const { props } = this;
    const { x1, y1, x2, y2 } = props;
    const linearGradientProps = {
      x1,
      y1,
      x2,
      y2,
    };
    return this.drawn({
      type: 'RNSVGLinearGradient',
      props: {
        ref: ref =>
          this.refMethod(ref as (LinearGradientElement & NativeMethods) | null),
        ...linearGradientProps,
        ...extractGradient(props, this),
      },
    });
  }
}
@Component({
  selector: 'LinearGradient',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class LinearGradient extends KeptComponent {
  @Input()
  x1?: LinearGradientProps['x1'] = undefined;
  @Input()
  x2?: LinearGradientProps['x2'] = undefined;
  @Input()
  y1?: LinearGradientProps['y1'] = undefined;
  @Input()
  y2?: LinearGradientProps['y2'] = undefined;
  @Input()
  gradientUnits?: LinearGradientProps['gradientUnits'] = undefined;
  @Input()
  gradientTransform?: LinearGradientProps['gradientTransform'] = undefined;
  @Input()
  id?: LinearGradientProps['id'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = LinearGradientElement;
  override readonly Kept = LinearGradient.Kept;
}
export default LinearGradient;
