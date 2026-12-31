import { createElement } from "react";
import { withoutXY } from '../lib/extract/extractProps';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/RectNativeComponent';
const RNSVGRect = "RNSVGRect";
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
export default class Rect extends Shape<RectProps> {
  static displayName = 'Rect';
  static defaultProps = {
    x: 0,
    y: 0,
    width: 0,
    height: 0
  };
  override render(): import("react").ReactElement<Record<string, unknown>> {
    const {
      props
    } = this;
    const {
      x,
      y,
      width,
      height,
      rx,
      ry
    } = props;
    const rectProps = {
      x,
      y,
      width,
      height,
      rx,
      ry
    };
    return createElement<Record<string, unknown>>(RNSVGRect, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (Rect & NativeMethods) | null),
      ...withoutXY(this, props),
      ...rectProps
    });
  }
}
