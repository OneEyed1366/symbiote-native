import { createElement } from "react";
import type { ReactNode } from 'react';
import extractViewBox from '../../core/lib/extract/extractViewBox';
import Shape from './Shape';
import '../fabric/SymbolNativeComponent';
const RNSVGSymbol = "RNSVGSymbol";
import type { NumberProp } from '../../core/lib/extract/types';
export interface SymbolProps {
  children?: ReactNode;
  id?: string;
  viewBox?: string;
  preserveAspectRatio?: string;
  opacity?: NumberProp;
}
export default class Symbol extends Shape<SymbolProps> {
  static displayName = 'Symbol';
  override render(): import("react").ReactElement<Record<string, unknown>> {
    const {
      props
    } = this;
    const {
      id,
      children
    } = props;
    const symbolProps = {
      name: id
    };
    return createElement<Record<string, unknown>>(RNSVGSymbol, {
      ref: (ref: import("@symbiote-native/react").IHostInstance | null) => this.refMethod(ref),
      ...symbolProps,
      ...extractViewBox(props)
    }, children);
  }
}
