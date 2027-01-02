import { createElement } from "react";
import { extract } from '../lib/extract/extractProps';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/LineNativeComponent';
const RNSVGLine = "RNSVGLine";
import type { NativeMethods } from 'react-native';
export interface LineProps extends CommonPathProps {
  opacity?: NumberProp;
  x1?: NumberProp;
  x2?: NumberProp;
  y1?: NumberProp;
  y2?: NumberProp;
}
export default class Line extends Shape<LineProps> {
  static displayName = 'Line';
  static defaultProps = {
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 0
  };
  override render(): import("react").ReactElement<Record<string, unknown>> {
    const {
      props
    } = this;
    const {
      x1,
      y1,
      x2,
      y2
    } = props;
    const lineProps = {
      ...extract(this, props),
      x1,
      y1,
      x2,
      y2
    };
    return createElement<Record<string, unknown>>(RNSVGLine, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (Line & NativeMethods) | null),
      ...lineProps
    });
  }
}
