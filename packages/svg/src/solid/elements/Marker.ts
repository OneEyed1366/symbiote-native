import { keptElement } from '@symbiote-native/solid/port-runtime';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import extractViewBox from '../../core/lib/extract/extractViewBox';
import type { NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/MarkerNativeComponent';
import type { NativeMethods } from 'react-native';
export type MarkerUnits = 'strokeWidth' | 'userSpaceOnUse';
export type Orient = 'auto' | 'auto-start-reverse';
export interface MarkerProps {
  children?: JSX.Element;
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
const Marker = keptElement(MarkerElement);
export default Marker;
