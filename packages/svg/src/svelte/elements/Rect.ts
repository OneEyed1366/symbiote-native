import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { withoutXY } from '../lib/extract/extractProps';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/RectNativeComponent';
import type { NativeMethods } from 'react-native';
export interface RectProps extends CommonPathProps {
  x?: NumberProp;
  y?: NumberProp;
  width?: NumberProp;
  height?: NumberProp;
  rx?: NumberProp;
  ry?: NumberProp;
  opacity?: NumberProp;
}
export class RectElement extends Shape<RectProps> {
  static displayName = 'Rect';
  static override defaultProps = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  render() {
    const { props } = this;
    const { x, y, width, height, rx, ry } = props;
    const rectProps = {
      x,
      y,
      width,
      height,
      rx,
      ry,
    };
    return this.drawn({
      type: 'RNSVGRect',
      props: {
        ref: ref => this.refMethod(ref as (RectElement & NativeMethods) | null),
        ...withoutXY(this, props),
        ...rectProps,
      },
    });
  }
}
const Rect = keptElement(RectElement);
export default Rect;
