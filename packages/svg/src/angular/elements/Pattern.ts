import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, TemplateRef } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import extractTransform from '../../core/lib/extract/extractTransform';
import extractViewBox from '../../core/lib/extract/extractViewBox';
import type { NumberProp, TransformProps, Units } from '../../core/lib/extract/types';
import units from '../../core/lib/units';
import Shape from './Shape';
import '../fabric/PatternNativeComponent';
import type { NativeMethods } from 'react-native';
export interface PatternProps extends TransformProps {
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
  x?: NumberProp;
  y?: NumberProp;
  width?: NumberProp;
  height?: NumberProp;
  patternTransform?: TransformProps['transform'];
  patternUnits?: Units;
  patternContentUnits?: Units;
  viewBox?: string;
  preserveAspectRatio?: string;
}
export class PatternElement extends Shape<PatternProps> {
  static displayName = 'Pattern';
  static override defaultProps = {
    x: '0%',
    y: '0%',
    width: '100%',
    height: '100%',
  };
  render() {
    const { props } = this;
    const {
      patternTransform,
      transform,
      id,
      x,
      y,
      width,
      height,
      patternUnits,
      patternContentUnits,
      children,
      viewBox,
      preserveAspectRatio,
    } = props;
    const matrix = extractTransform(patternTransform || transform || props);
    const patternProps = {
      x,
      y,
      width,
      height,
      name: id,
      matrix,
      patternTransform: matrix,
      patternUnits: (patternUnits && units[patternUnits]) || 0,
      patternContentUnits: patternContentUnits ? units[patternContentUnits] : 1,
    };
    return this.drawn({
      type: 'RNSVGPattern',
      props: {
        ref: ref =>
          this.refMethod(ref as (PatternElement & NativeMethods) | null),
        ...patternProps,
        ...extractViewBox({
          viewBox,
          preserveAspectRatio,
        }),
      },
      children: children,
    });
  }
}
@Component({
  selector: 'Pattern',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class Pattern extends KeptComponent {
  @Input()
  translate?: PatternProps['translate'] = undefined;
  @Input()
  translateX?: PatternProps['translateX'] = undefined;
  @Input()
  translateY?: PatternProps['translateY'] = undefined;
  @Input()
  origin?: PatternProps['origin'] = undefined;
  @Input()
  originX?: PatternProps['originX'] = undefined;
  @Input()
  originY?: PatternProps['originY'] = undefined;
  @Input()
  scale?: PatternProps['scale'] = undefined;
  @Input()
  scaleX?: PatternProps['scaleX'] = undefined;
  @Input()
  scaleY?: PatternProps['scaleY'] = undefined;
  @Input()
  skew?: PatternProps['skew'] = undefined;
  @Input()
  skewX?: PatternProps['skewX'] = undefined;
  @Input()
  skewY?: PatternProps['skewY'] = undefined;
  @Input()
  rotation?: PatternProps['rotation'] = undefined;
  @Input()
  x?: PatternProps['x'] = undefined;
  @Input()
  y?: PatternProps['y'] = undefined;
  @Input()
  transform?: PatternProps['transform'] = undefined;
  @Input()
  id?: PatternProps['id'] = undefined;
  @Input()
  width?: PatternProps['width'] = undefined;
  @Input()
  height?: PatternProps['height'] = undefined;
  @Input()
  patternTransform?: PatternProps['patternTransform'] = undefined;
  @Input()
  patternUnits?: PatternProps['patternUnits'] = undefined;
  @Input()
  patternContentUnits?: PatternProps['patternContentUnits'] = undefined;
  @Input()
  viewBox?: PatternProps['viewBox'] = undefined;
  @Input()
  preserveAspectRatio?: PatternProps['preserveAspectRatio'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = PatternElement;
  override readonly Kept = Pattern.Kept;
}
export default Pattern;
