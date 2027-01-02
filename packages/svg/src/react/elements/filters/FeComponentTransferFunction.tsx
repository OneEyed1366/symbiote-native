import React from 'react';
import type { NumberArray,NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
type FunctionChannel = 'R' | 'G' | 'B' | 'A' | 'UNKNOWN';
type FunctionType = 'identity' | 'table' | 'discrete' | 'linear' | 'gamma';
export type FeComponentTransferFunctionProps = {
  type: FunctionType;
  tableValues?: NumberArray;
  slope?: NumberProp;
  intercept?: NumberProp;
  amplitude?: NumberProp;
  exponent?: NumberProp;
  offset?: NumberProp;
};
export default class FeComponentTransferFunction extends FilterPrimitive<FeComponentTransferFunctionProps> {
  channel: FunctionChannel = 'UNKNOWN';
  static defaultProps: React.ComponentProps<typeof FeComponentTransferFunction> = {
    type: 'identity',
    tableValues: [],
    slope: 1,
    intercept: 0,
    amplitude: 1,
    exponent: 1,
    offset: 0
  };
  override render() {
    warnUnimplementedFilter();
    return null;
  }
}
export type FeFuncRProps = FeComponentTransferFunctionProps;
export class FeFuncR extends FeComponentTransferFunction {
  static displayName = 'FeFuncR';
  override channel: FunctionChannel = 'R';
}
export type FeFuncGProps = FeComponentTransferFunctionProps;
export class FeFuncG extends FeComponentTransferFunction {
  static displayName = 'FeFuncG';
  override channel: FunctionChannel = 'G';
}
export type FeFuncBProps = FeComponentTransferFunctionProps;
export class FeFuncB extends FeComponentTransferFunction {
  static displayName = 'FeFuncB';
  override channel: FunctionChannel = 'B';
}
export type FeFuncAProps = FeComponentTransferFunctionProps;
export class FeFuncA extends FeComponentTransferFunction {
  static displayName = 'FeFuncA';
  override channel: FunctionChannel = 'A';
}
