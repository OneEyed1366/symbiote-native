import { createElement } from "react";
import type { ReactNode } from 'react';
import { withoutXY } from '../lib/extract/extractProps';
import type { NumberProp } from '../../core/lib/extract/types';
import G from './G';
import '../fabric/ForeignObjectNativeComponent';
const RNSVGForeignObject = "RNSVGForeignObject";
import type { NativeMethods } from 'react-native';
export interface ForeignObjectProps {
  children?: ReactNode;
  x?: NumberProp;
  y?: NumberProp;
  width?: NumberProp;
  height?: NumberProp;
}
export default class ForeignObject extends G<ForeignObjectProps> {
  static override displayName = 'ForeignObject';
  static defaultProps = {
    x: '0%',
    y: '0%',
    width: '100%',
    height: '100%'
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
      children
    } = props;
    const foreignObjectProps = {
      x,
      y,
      width,
      height
    };
    return createElement<Record<string, unknown>>(RNSVGForeignObject, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (ForeignObject & NativeMethods) | null),
      ...withoutXY(this, props),
      ...foreignObjectProps
    }, children);
  }
}
