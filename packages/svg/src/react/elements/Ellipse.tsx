import { createElement } from "react";
import { extract } from '../lib/extract/extractProps';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/EllipseNativeComponent';
const RNSVGEllipse = "RNSVGEllipse";
import type { NativeMethods } from 'react-native';
export interface EllipseProps extends CommonPathProps {
  cx?: NumberProp;
  cy?: NumberProp;
  opacity?: NumberProp;
  rx?: NumberProp;
  ry?: NumberProp;
}
export default class Ellipse extends Shape<EllipseProps> {
  static displayName = 'Ellipse';
  static defaultProps = {
    cx: 0,
    cy: 0,
    rx: 0,
    ry: 0
  };
  override render(): import("react").ReactElement<Record<string, unknown>> {
    const {
      props
    } = this;
    const {
      cx,
      cy,
      rx,
      ry
    } = props;
    const ellipseProps = {
      ...extract(this, props),
      cx,
      cy,
      rx,
      ry
    };
    return createElement<Record<string, unknown>>(RNSVGEllipse, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (Ellipse & NativeMethods) | null),
      ...ellipseProps
    });
  }
}
