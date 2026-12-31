import { Component } from 'react';
import type { NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
export interface FePointLightProps {
  x?: NumberProp;
  y?: NumberProp;
  z?: NumberProp;
}
export default class FePointLight extends Component<FePointLightProps> {
  static displayName = 'FePointLight';
  static defaultProps = {};
  override render() {
    warnUnimplementedFilter();
    return null;
  }
}
