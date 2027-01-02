import { createElement } from "react";
import React from 'react';
import { type NativeMethods } from 'react-native';
import '../../fabric/FeMergeNativeComponent';
const RNSVGFeMerge = "RNSVGFeMerge";
import { extractFeMerge, extractFilter } from '../../lib/extract/extractFilter';
import FilterPrimitive from './FilterPrimitive';
export interface FeMergeProps {
  children?: React.ReactElement | Array<React.ReactElement>;
}
export default class FeMerge extends FilterPrimitive<FeMergeProps> {
  static displayName = 'FeMerge';
  static defaultProps = {
    ...this.defaultPrimitiveProps
  };
  override render(): import("react").ReactElement<Record<string, unknown>> {
    return createElement<Record<string, unknown>>(RNSVGFeMerge, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (FeMerge & NativeMethods) | null),
      ...extractFilter(this.props),
      ...extractFeMerge(this.props, this)
    });
  }
}
