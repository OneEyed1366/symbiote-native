import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, TemplateRef } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import extractViewBox from '../../core/lib/extract/extractViewBox';
import type { NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/MarkerNativeComponent';
import type { NativeMethods } from 'react-native';
export type MarkerUnits = 'strokeWidth' | 'userSpaceOnUse';
export type Orient = 'auto' | 'auto-start-reverse';
export interface MarkerProps {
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
  refX?: NumberProp;
  refY?: NumberProp;
  markerWidth?: NumberProp;
  markerHeight?: NumberProp;
  markerUnits?: MarkerUnits;
  orient?: Orient | NumberProp;
}
export class MarkerElement extends Shape<MarkerProps> {
  static displayName = 'Marker';
  static override defaultProps = {
    refX: 0,
    refY: 0,
    orient: '0',
    markerWidth: 3,
    markerHeight: 3,
    markerUnits: 'strokeWidth',
  };
  render() {
    const { props } = this;
    const {
      id,
      viewBox,
      preserveAspectRatio,
      refX,
      refY,
      markerUnits,
      orient,
      markerWidth,
      markerHeight,
      children,
    } = props;
    const markerProps = {
      name: id,
      refX,
      refY,
      markerUnits,
      orient: String(orient),
      markerWidth,
      markerHeight,
    };
    return this.drawn({
      type: 'RNSVGMarker',
      props: {
        ref: ref =>
          this.refMethod(ref as (MarkerElement & NativeMethods) | null),
        ...markerProps,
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
  selector: 'Marker',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class Marker extends KeptComponent {
  @Input()
  id?: MarkerProps['id'] = undefined;
  @Input()
  viewBox?: MarkerProps['viewBox'] = undefined;
  @Input()
  preserveAspectRatio?: MarkerProps['preserveAspectRatio'] = undefined;
  @Input()
  refX?: MarkerProps['refX'] = undefined;
  @Input()
  refY?: MarkerProps['refY'] = undefined;
  @Input()
  markerWidth?: MarkerProps['markerWidth'] = undefined;
  @Input()
  markerHeight?: MarkerProps['markerHeight'] = undefined;
  @Input()
  markerUnits?: MarkerProps['markerUnits'] = undefined;
  @Input()
  orient?: MarkerProps['orient'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = MarkerElement;
  override readonly Kept = Marker.Kept;
}
export default Marker;
