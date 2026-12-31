import { createElement } from "react";
import type { ReactNode } from 'react';
import { extract } from '../lib/extract/extractProps';
import Shape from './Shape';
import '../fabric/ClipPathNativeComponent';
const RNSVGClipPath = "RNSVGClipPath";
export interface ClipPathProps {
  children?: ReactNode;
  id?: string;
}
export default class ClipPath extends Shape<ClipPathProps> {
  static displayName = 'ClipPath';
  override render() {
    const {
      props
    } = this;
    return createElement(RNSVGClipPath, {
      ref: this.refMethod,
      ...extract(this, props)
    }, props.children);
  }
}
