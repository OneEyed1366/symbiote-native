import { createElement } from "react";
import * as React from 'react';
import { Component } from 'react';
import '../fabric/DefsNativeComponent';
const RNSVGDefs = "RNSVGDefs";
export default class Defs extends Component<React.PropsWithChildren> {
  static displayName = 'Defs';
  override render() {
    return createElement(RNSVGDefs, {}, this.props.children);
  }
}
