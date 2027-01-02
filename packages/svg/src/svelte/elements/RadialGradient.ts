import { keptElement } from '@symbiote-native/svelte/port-runtime';
import type { Snippet } from 'svelte';
import extractGradient from '../lib/extract/extractGradient';
import type { NumberProp, TransformProps, Units } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/RadialGradientNativeComponent';
import type { NativeMethods } from 'react-native';
export interface RadialGradientProps {
  children?: (
    | Snippet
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
const RadialGradient = keptElement(RadialGradientElement);
export default RadialGradient;
