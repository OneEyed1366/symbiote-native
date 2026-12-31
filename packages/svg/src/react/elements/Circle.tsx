import { createElement } from "react";
import { extract } from '../lib/extract/extractProps';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/CircleNativeComponent';
const RNSVGCircle = "RNSVGCircle";
import type { NativeMethods } from 'react-native';
export interface CircleProps extends CommonPathProps {
  cx?: NumberProp;
  cy?: NumberProp;
  opacity?: NumberProp;
  r?: NumberProp;
}
export default class Circle extends Shape<CircleProps> {
  static displayName = 'Circle';
  static defaultProps = {
    cx: 0,
    cy: 0,
    r: 0
  };
  override render(): import("react").ReactElement<Record<string, unknown>> {
    const {
      props
    } = this;
    const {
      cx,
      cy,
      r
    } = props;
    const circleProps = {
      ...extract(this, props),
      cx,
      cy,
      r
    };
    return createElement<Record<string, unknown>>(RNSVGCircle, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (Circle & NativeMethods) | null),
      ...circleProps
    });
  }
}
