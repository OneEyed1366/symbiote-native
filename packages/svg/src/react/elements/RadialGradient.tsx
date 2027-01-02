import { createElement } from "react";
import type { ReactElement } from 'react';
import extractGradient from '../lib/extract/extractGradient';
import type { NumberProp, TransformProps, Units } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/RadialGradientNativeComponent';
const RNSVGRadialGradient = "RNSVGRadialGradient";
import type { NativeMethods } from 'react-native';
export interface RadialGradientProps {
  children?: ReactElement[];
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
export default class RadialGradient extends Shape<RadialGradientProps> {
  static displayName = 'RadialGradient';
  static defaultProps = {
    cx: '50%',
    cy: '50%',
    r: '50%'
  };
  override render(): import("react").ReactElement<Record<string, unknown>> {
    const {
      props
    } = this;
    const {
      rx,
      ry,
      r,
      cx,
      cy,
      fx = cx,
      fy = cy
    } = props;
    const radialGradientProps = {
      fx,
      fy,
      rx: rx || r,
      ry: ry || r,
      cx,
      cy
    };
    return createElement<Record<string, unknown>>(RNSVGRadialGradient, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (RadialGradient & NativeMethods) | null),
      ...radialGradientProps,
      ...extractGradient(props, this)
    });
  }
}
