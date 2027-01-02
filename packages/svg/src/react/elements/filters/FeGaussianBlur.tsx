import { createElement } from "react";
import React from 'react';
import { type NativeMethods } from 'react-native';
import '../../fabric/FeGaussianBlurNativeComponent';
const RNSVGFeGaussianBlur = "RNSVGFeGaussianBlur";
import { extractFeGaussianBlur, extractFilter, extractIn } from '../../lib/extract/extractFilter';
import type { FilterEdgeMode,NumberArray } from '../../../core/lib/extract/types';
import FilterPrimitive from './FilterPrimitive';
export interface FeGaussianBlurProps {
  in?: string;
  stdDeviation?: NumberArray;
  edgeMode?: FilterEdgeMode;
}
export default class FeGaussianBlur extends FilterPrimitive<FeGaussianBlurProps> {
  static displayName = 'FeGaussianBlur';
  static defaultProps: React.ComponentProps<typeof FeGaussianBlur> = {
    ...this.defaultPrimitiveProps,
    stdDeviation: 0,
    edgeMode: 'none'
  };
  override render(): import("react").ReactElement<Record<string, unknown>> {
    return createElement<Record<string, unknown>>(RNSVGFeGaussianBlur, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (FeGaussianBlur & NativeMethods) | null),
      ...extractFilter(this.props),
      ...extractIn(this.props),
      ...extractFeGaussianBlur(this.props)
    });
  }
}
