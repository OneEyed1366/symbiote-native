import { createElement } from "react";
import type { Component } from 'react';
import extractProps, { propsAndStyles } from '../lib/extract/extractProps';
import extractTransform from '../../core/lib/extract/extractTransform';
import type { TextChild } from '../lib/extract/extractText';
import extractText, { setTSpan } from '../lib/extract/extractText';
import { pickNotNil } from '../../core/lib/util';
import Shape from './Shape';
import type { ColumnMajorTransformMatrix, CommonPathProps, FontProps, NumberArray, NumberProp } from '../../core/lib/extract/types';
import '../fabric/TSpanNativeComponent';
const RNSVGTSpan = "RNSVGTSpan";
export interface TSpanProps extends CommonPathProps, FontProps {
  children?: TextChild;
  x?: NumberArray;
  y?: NumberArray;
  dx?: NumberArray;
  dy?: NumberArray;
  rotate?: NumberArray;
  inlineSize?: NumberProp;
}
export default class TSpan extends Shape<TSpanProps> {
  static displayName = 'TSpan';
  override setNativeProps = (props: TSpanProps & {
    matrix?: ColumnMajorTransformMatrix;
    style?: [] | unknown;
  }) => {
    const matrix = !props.matrix && extractTransform(props);
    if (matrix) {
      props.matrix = matrix;
    }
    const prop = propsAndStyles(props);
    Object.assign(prop, pickNotNil(extractText(prop, false)));
    this.root && this.root.setNativeProps(prop);
  };
  override render() {
    const prop = propsAndStyles(this.props);
    const props = extractProps({
      ...prop,
      x: null,
      y: null
    }, this);
    Object.assign(props, extractText(prop, false));
    props.ref = this.refMethod as (instance: Component | null) => void;
    return createElement(RNSVGTSpan, {
      ...props
    });
  }
}
setTSpan(TSpan);
