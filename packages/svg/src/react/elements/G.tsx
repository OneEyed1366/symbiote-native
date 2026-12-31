import { createElement } from "react";
import type { ReactNode } from 'react';
import extractProps, { propsAndStyles } from '../lib/extract/extractProps';
import { extractFont } from '../lib/extract/extractText';
import extractTransform from '../../core/lib/extract/extractTransform';
import type { CommonPathProps, FontProps, NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/GroupNativeComponent';
const RNSVGGroup = "RNSVGGroup";
import type { NativeMethods } from 'react-native';
export interface GProps extends CommonPathProps, FontProps {
  children?: ReactNode;
  opacity?: NumberProp;
}
export default class G<P> extends Shape<GProps & P> {
  static displayName = 'G';
  override setNativeProps = (props: GProps & P & {
    matrix?: number[];
  }) => {
    const matrix = !props.matrix && extractTransform(props);
    if (matrix) {
      props.matrix = matrix;
    }
    this.root?.setNativeProps(props);
  };
  override render(): import("react").ReactElement<Record<string, unknown>> {
    const {
      props
    } = this;
    const prop = propsAndStyles(props);
    const extractedProps = extractProps(prop, this);
    const font = extractFont(prop);
    if (hasProps(font)) {
      extractedProps.font = font;
    }
    return createElement<Record<string, unknown>>(RNSVGGroup, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (G<P> & NativeMethods) | null),
      ...extractedProps
    }, props.children);
  }
}
const hasProps = (obj: object) => {
  for (const _ in obj) {
    return true;
  }
  return false;
};
