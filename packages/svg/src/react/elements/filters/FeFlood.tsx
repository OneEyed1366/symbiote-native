import { createElement } from "react";
import React from 'react';
import { type NativeMethods } from 'react-native';
import type { IColorValue as ColorValue } from "@symbiote-native/react";
import '../../fabric/FeFloodNativeComponent';
const RNSVGFeFlood = "RNSVGFeFlood";
import extractFeFlood, { extractFilter } from '../../lib/extract/extractFilter';
import type { NumberProp } from '../../../core/lib/extract/types';
import FilterPrimitive from './FilterPrimitive';
export interface FeFloodProps {
  in?: string;
  floodColor?: ColorValue;
  floodOpacity?: NumberProp;
}
export default class FeFlood extends FilterPrimitive<FeFloodProps> {
  static displayName = 'FeFlood';
  static defaultProps: React.ComponentProps<typeof FeFlood> = {
    ...this.defaultPrimitiveProps,
    floodColor: 'black',
    floodOpacity: 1
  };
  override render(): import("react").ReactElement<Record<string, unknown>> {
    return createElement<Record<string, unknown>>(RNSVGFeFlood, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (FeFlood & NativeMethods) | null),
      ...extractFilter(this.props),
      ...extractFeFlood(this.props)
    });
  }
}
