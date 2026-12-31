import { createElement } from "react";
import React from 'react';
import { type NativeMethods } from 'react-native';
import '../../fabric/FeOffsetNativeComponent';
const RNSVGFeOffset = "RNSVGFeOffset";
import { extractFilter, extractIn } from '../../lib/extract/extractFilter';
import type { NumberProp } from '../../../core/lib/extract/types';
import FilterPrimitive from './FilterPrimitive';
export interface FeOffsetProps {
  in?: string;
  dx?: NumberProp;
  dy?: NumberProp;
}
export default class FeOffset extends FilterPrimitive<FeOffsetProps> {
  static displayName = 'FeOffset';
  static defaultProps: React.ComponentProps<typeof FeOffset> = {
    ...this.defaultPrimitiveProps,
    dx: 0,
    dy: 0
  };
  override render(): import("react").ReactElement<Record<string, unknown>> {
    return createElement<Record<string, unknown>>(RNSVGFeOffset, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (FeOffset & NativeMethods) | null),
      ...this.props,
      ...extractFilter(this.props),
      ...extractIn(this.props)
    });
  }
}
