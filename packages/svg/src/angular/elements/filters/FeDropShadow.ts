import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import type { IColorValue as ColorValue } from '@symbiote-native/angular';
import { type NumberArray, type NumberProp } from '../../../core/lib/extract/types';
import FeFlood from './FeFlood';
import FeGaussianBlur from './FeGaussianBlur';
import FeMerge from './FeMerge';
import FeMergeNode from './FeMergeNode';
import FeOffset from './FeOffset';
import FilterPrimitive from './FilterPrimitive';
import FeComposite from './FeComposite';
export interface FeDropShadowProps {
  in?: string;
  stdDeviation?: NumberArray;
  dx?: NumberProp;
  dy?: NumberProp;
  floodColor?: ColorValue;
  floodOpacity?: NumberProp;
}
export class FeDropShadowElement extends FilterPrimitive<FeDropShadowProps> {
  static displayName = 'FeDropShadow';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    const {
      stdDeviation,
      in: in1 = 'SourceGraphic',
      dx,
      dy,
      result,
    } = this.props;
    return [
      this.drawn({
        type: FeGaussianBlur,
        props: {
          in: in1,
          stdDeviation: stdDeviation,
        },
      }),
      this.drawn({
        type: FeOffset,
        props: {
          dx: dx,
          dy: dy,
          result: 'offsetblur',
        },
      }),
      this.drawn({
        type: FeFlood,
        props: {
          floodColor: this.props.floodColor,
          floodOpacity: this.props.floodOpacity,
        },
      }),
      this.drawn({
        type: FeComposite,
        props: {
          in2: 'offsetblur',
          operator: 'in',
        },
      }),
      this.drawn({
        type: FeMerge,
        props: {
          result: result,
        },
        children: [
          this.drawn({
            type: FeMergeNode,
            props: {},
          }),
          this.drawn({
            type: FeMergeNode,
            props: {
              in: in1,
            },
          }),
        ],
      }),
    ];
  }
}
@Component({
  selector: 'FeDropShadow',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeDropShadow extends KeptComponent {
  @Input()
  in?: FeDropShadowProps['in'] = undefined;
  @Input()
  stdDeviation?: FeDropShadowProps['stdDeviation'] = undefined;
  @Input()
  dx?: FeDropShadowProps['dx'] = undefined;
  @Input()
  dy?: FeDropShadowProps['dy'] = undefined;
  @Input()
  floodColor?: FeDropShadowProps['floodColor'] = undefined;
  @Input()
  floodOpacity?: FeDropShadowProps['floodOpacity'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeDropShadowElement;
  override readonly Kept = FeDropShadow.Kept;
}
export default FeDropShadow;
