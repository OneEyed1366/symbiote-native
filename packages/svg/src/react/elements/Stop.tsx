import { Component } from 'react';
import type { IColorValue as ColorValue } from "@symbiote-native/react";
import type { NumberProp } from '../../core/lib/extract/types';
export interface StopProps {
  stopColor?: ColorValue;
  stopOpacity?: NumberProp;
  offset?: NumberProp;
  parent?: Component;
}
export default class Stop extends Component<StopProps> {
  static displayName = 'Stop';
  setNativeProps = () => {
    const {
      parent
    } = this.props;
    if (parent) {
      parent.forceUpdate();
    }
  };
  override render() {
    return null;
  }
}
