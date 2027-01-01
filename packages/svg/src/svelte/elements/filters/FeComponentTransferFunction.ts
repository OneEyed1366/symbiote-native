import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { type NumberArray, type NumberProp } from '../../../core/lib/extract/types';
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
export class FeComponentTransferFunctionElement extends FilterPrimitive<FeComponentTransferFunctionProps> {
  channel: FunctionChannel = 'UNKNOWN';
  static override defaultProps: ConstructorParameters<
    typeof FeComponentTransferFunctionElement
  >[0] = {
    type: 'identity',
    tableValues: [],
    slope: 1,
    intercept: 0,
    amplitude: 1,
    exponent: 1,
    offset: 0,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
const FeComponentTransferFunction = keptElement(
  FeComponentTransferFunctionElement,
);
export default FeComponentTransferFunction;
export type FeFuncRProps = FeComponentTransferFunctionProps;
export class FeFuncRElement extends FeComponentTransferFunctionElement {
  static displayName = 'FeFuncR';
  override channel: FunctionChannel = 'R';
}
export const FeFuncR = keptElement(FeFuncRElement);
export type FeFuncGProps = FeComponentTransferFunctionProps;
export class FeFuncGElement extends FeComponentTransferFunctionElement {
  static displayName = 'FeFuncG';
  override channel: FunctionChannel = 'G';
}
export const FeFuncG = keptElement(FeFuncGElement);
export type FeFuncBProps = FeComponentTransferFunctionProps;
export class FeFuncBElement extends FeComponentTransferFunctionElement {
  static displayName = 'FeFuncB';
  override channel: FunctionChannel = 'B';
}
export const FeFuncB = keptElement(FeFuncBElement);
export type FeFuncAProps = FeComponentTransferFunctionProps;
export class FeFuncAElement extends FeComponentTransferFunctionElement {
  static displayName = 'FeFuncA';
  override channel: FunctionChannel = 'A';
}
export const FeFuncA = keptElement(FeFuncAElement);
