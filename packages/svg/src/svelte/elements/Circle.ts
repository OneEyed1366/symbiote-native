import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { extract } from '../lib/extract/extractProps';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/CircleNativeComponent';
import type { NativeMethods } from 'react-native';
export interface CircleProps extends CommonPathProps {
  cx?: NumberProp;
  cy?: NumberProp;
  opacity?: NumberProp;
  r?: NumberProp;
}
export class CircleElement extends Shape<CircleProps> {
  static displayName = 'Circle';
  static override defaultProps = {
    cx: 0,
    cy: 0,
    r: 0,
  };
  render() {
    const { props } = this;
    const { cx, cy, r } = props;
    const circleProps = {
      ...extract(this, props),
      cx,
      cy,
      r,
    };
    return this.drawn({
      type: 'RNSVGCircle',
      props: {
        ref: ref =>
          this.refMethod(ref as (CircleElement & NativeMethods) | null),
        ...circleProps,
      },
    });
  }
}
const Circle = keptElement(CircleElement);
export default Circle;
