import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { keptElement } from '@symbiote-native/svelte/port-runtime';
import FilterPrimitive from './FilterPrimitive';
export interface FeMergeNodeProps {
  in?: string;
  parent?: PortedComponent;
}
export class FeMergeNodeElement extends FilterPrimitive<FeMergeNodeProps> {
  static displayName = 'FeMergeNode';
  override setNativeProps = () => {
    const { parent } = this.props;
    if (parent) {
      parent.forceUpdate();
    }
  };
  render() {
    return null;
  }
}
const FeMergeNode = keptElement(FeMergeNodeElement);
export default FeMergeNode;
