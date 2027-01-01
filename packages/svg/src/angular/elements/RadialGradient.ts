import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, TemplateRef } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import extractGradient from '../lib/extract/extractGradient';
import type { NumberProp, TransformProps, Units } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/RadialGradientNativeComponent';
import type { NativeMethods } from 'react-native';
export interface RadialGradientProps {
  children?: (
    | TemplateRef<unknown>
    | {
        type: string | object;
        props: object;
        children?: unknown;
      }
  )[];
  fx?: NumberProp;
  fy?: NumberProp;
  rx?: NumberProp;
  ry?: NumberProp;
  cx?: NumberProp;
  cy?: NumberProp;
  r?: NumberProp;
  gradientUnits?: Units;
  gradientTransform?: TransformProps['transform'];
  id?: string;
}
export class RadialGradientElement extends Shape<RadialGradientProps> {
  static displayName = 'RadialGradient';
  static override defaultProps = {
    cx: '50%',
    cy: '50%',
    r: '50%',
  };
  render() {
    const { props } = this;
    const { rx, ry, r, cx, cy, fx = cx, fy = cy } = props;
    const radialGradientProps = {
      fx,
      fy,
      rx: rx || r,
      ry: ry || r,
      cx,
      cy,
    };
    return this.drawn({
      type: 'RNSVGRadialGradient',
      props: {
        ref: ref =>
          this.refMethod(ref as (RadialGradientElement & NativeMethods) | null),
        ...radialGradientProps,
        ...extractGradient(props, this),
      },
    });
  }
}
@Component({
  selector: 'RadialGradient',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class RadialGradient extends KeptComponent {
  @Input()
  fx?: RadialGradientProps['fx'] = undefined;
  @Input()
  fy?: RadialGradientProps['fy'] = undefined;
  @Input()
  rx?: RadialGradientProps['rx'] = undefined;
  @Input()
  ry?: RadialGradientProps['ry'] = undefined;
  @Input()
  cx?: RadialGradientProps['cx'] = undefined;
  @Input()
  cy?: RadialGradientProps['cy'] = undefined;
  @Input()
  r?: RadialGradientProps['r'] = undefined;
  @Input()
  gradientUnits?: RadialGradientProps['gradientUnits'] = undefined;
  @Input()
  gradientTransform?: RadialGradientProps['gradientTransform'] = undefined;
  @Input()
  id?: RadialGradientProps['id'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = RadialGradientElement;
  override readonly Kept = RadialGradient.Kept;
}
export default RadialGradient;
