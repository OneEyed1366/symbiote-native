import { createElement } from "react";
import { extract } from '../lib/extract/extractProps';
import Shape from './Shape';
import '../fabric/PathNativeComponent';
const RNSVGPath = "RNSVGPath";
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import type { NativeMethods } from 'react-native';
export interface PathProps extends CommonPathProps {
  d?: string;
  opacity?: NumberProp;
}
export default class Path extends Shape<PathProps> {
  static displayName = 'Path';
  override render(): import("react").ReactElement<Record<string, unknown>> {
    const {
      props
    } = this;
    const {
      d
    } = props;
    const pathProps = {
      ...extract(this, props),
      d
    };
    return createElement<Record<string, unknown>>(RNSVGPath, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (Path & NativeMethods) | null),
      ...pathProps
    });
  }
}
