import { createElement } from "react";
import React from 'react';
import { type NativeMethods } from 'react-native';
import '../../fabric/FilterNativeComponent';
const RNSVGFilter = "RNSVGFilter";
import type { NumberProp,Units } from '../../../core/lib/extract/types';
import Shape from '../Shape';
export interface FilterProps {
  children?: React.ReactNode;
  id?: string;
  x?: NumberProp;
  y?: NumberProp;
  width?: NumberProp;
  height?: NumberProp;
  filterUnits?: Units;
  primitiveUnits?: Units;
}
export default class Filter extends Shape<FilterProps> {
  static displayName = 'Filter';
  static defaultProps: React.ComponentProps<typeof Filter> = {
    x: '-10%',
    y: '-10%',
    width: '120%',
    height: '120%',
    filterUnits: 'objectBoundingBox',
    primitiveUnits: 'userSpaceOnUse'
  };
  override render(): import("react").ReactElement<Record<string, unknown>> {
    const {
      id,
      x,
      y,
      width,
      height,
      filterUnits,
      primitiveUnits
    } = this.props;
    const filterProps = {
      name: id,
      x,
      y,
      width,
      height,
      filterUnits,
      primitiveUnits
    };
    return createElement<Record<string, unknown>>(RNSVGFilter, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref as (Filter & NativeMethods) | null),
      ...filterProps
    }, this.props.children);
  }
}
