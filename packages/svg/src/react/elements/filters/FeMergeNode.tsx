import React from 'react';
import FilterPrimitive from './FilterPrimitive';
export interface FeMergeNodeProps {
  in?: string;
  parent?: React.Component;
}
export default class FeMergeNode extends FilterPrimitive<FeMergeNodeProps> {
  static displayName = 'FeMergeNode';
  override setNativeProps = () => {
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
