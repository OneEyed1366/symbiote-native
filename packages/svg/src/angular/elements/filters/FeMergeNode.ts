import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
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
@Component({
  selector: 'FeMergeNode',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeMergeNode extends KeptComponent {
  @Input()
  in?: FeMergeNodeProps['in'] = undefined;
  @Input()
  parent?: FeMergeNodeProps['parent'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeMergeNodeElement;
  override readonly Kept = FeMergeNode.Kept;
}
export default FeMergeNode;
