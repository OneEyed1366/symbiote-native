import { keptElement } from '@symbiote-native/svelte/port-runtime';
import type { Snippet } from 'svelte';
import extractGradient from '../lib/extract/extractGradient';
import type { NumberProp, TransformProps, Units } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/LinearGradientNativeComponent';
import type { NativeMethods } from 'react-native';
export interface LinearGradientProps {
  children?: (
    | Snippet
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
const LinearGradient = keptElement(LinearGradientElement);
export default LinearGradient;
