import { createElement } from "react";
import React from 'react';
import { type NativeMethods } from 'react-native';
import '../../fabric/FeColorMatrixNativeComponent';
const RNSVGFeColorMatrix = "RNSVGFeColorMatrix";
import { extractFeColorMatrix, extractFilter, extractIn } from '../../lib/extract/extractFilter';
import type { FilterColorMatrixType,NumberArray } from '../../../core/lib/extract/types';
import FilterPrimitive from './FilterPrimitive';
export type FeColorMatrixProps = {
  in?: string;
  type?: FilterColorMatrixType;
  values?: NumberArray;
};
export default class FeColorMatrix extends FilterPrimitive<FeColorMatrixProps> {
  static displayName = 'FeColorMatrix';
  static defaultProps: React.ComponentProps<typeof FeColorMatrix> = {
    ...this.defaultPrimitiveProps,
    type: 'matrix',
    values: ''
  };
  override render(): import("react").ReactElement<Record<string, unknown>> {
    return createElement<Record<string, unknown>>(RNSVGFeColorMatrix, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (FeColorMatrix & NativeMethods) | null),
      ...extractFilter(this.props),
      ...extractIn(this.props),
      ...extractFeColorMatrix(this.props)
    });
  }
}
