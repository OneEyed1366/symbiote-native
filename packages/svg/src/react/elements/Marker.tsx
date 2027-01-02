import { createElement } from "react";
import type { ReactNode } from 'react';
import extractViewBox from '../../core/lib/extract/extractViewBox';
import type { NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/MarkerNativeComponent';
const RNSVGMarker = "RNSVGMarker";
import type { NativeMethods } from 'react-native';
export type MarkerUnits = 'strokeWidth' | 'userSpaceOnUse';
export type Orient = 'auto' | 'auto-start-reverse';
export interface MarkerProps {
  children?: ReactNode;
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
export default class Marker extends Shape<MarkerProps> {
  static displayName = 'Marker';
  static defaultProps = {
    refX: 0,
    refY: 0,
    orient: '0',
    markerWidth: 3,
    markerHeight: 3,
    markerUnits: 'strokeWidth'
  };
  override render(): import("react").ReactElement<Record<string, unknown>> {
    const {
      props
    } = this;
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
      children
    } = props;
    const markerProps = {
      name: id,
      refX,
      refY,
      markerUnits,
      orient: String(orient),
      markerWidth,
      markerHeight
    };
    return createElement<Record<string, unknown>>(RNSVGMarker, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (Marker & NativeMethods) | null),
      ...markerProps,
      ...extractViewBox({
        viewBox,
        preserveAspectRatio
      })
    }, children);
  }
}
