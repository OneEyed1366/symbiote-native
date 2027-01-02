import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, TemplateRef } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { type NativeMethods } from 'react-native';
import '../../fabric/FilterNativeComponent';
import { type NumberProp, type Units } from '../../../core/lib/extract/types';
import Shape from '../Shape';
export interface FilterProps {
  children?:
    | TemplateRef<unknown>
    | {
        type: string | object;
        props: object;
        children?: unknown;
      }
    | (
        | TemplateRef<unknown>
        | {
            type: string | object;
            props: object;
            children?: unknown;
          }
      )[]
    | undefined;
  id?: string;
  x?: NumberProp;
  y?: NumberProp;
  width?: NumberProp;
  height?: NumberProp;
  filterUnits?: Units;
  primitiveUnits?: Units;
}
export class FilterElement extends Shape<FilterProps> {
  static displayName = 'Filter';
  static override defaultProps: ConstructorParameters<typeof FilterElement>[0] = {
    x: '-10%',
    y: '-10%',
    width: '120%',
    height: '120%',
    filterUnits: 'objectBoundingBox',
    primitiveUnits: 'userSpaceOnUse',
  };
  render() {
    const { id, x, y, width, height, filterUnits, primitiveUnits } = this.props;
    const filterProps = {
      name: id,
      x,
      y,
      width,
      height,
      filterUnits,
      primitiveUnits,
    };
    return this.drawn({
      type: 'RNSVGFilter',
      props: {
        ref: ref =>
          this.refMethod(ref as (FilterElement & NativeMethods) | null),
        ...filterProps,
      },
      children: this.props.children,
    });
  }
}
@Component({
  selector: 'Filter',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class Filter extends KeptComponent {
  @Input()
  id?: FilterProps['id'] = undefined;
  @Input()
  x?: FilterProps['x'] = undefined;
  @Input()
  y?: FilterProps['y'] = undefined;
  @Input()
  width?: FilterProps['width'] = undefined;
  @Input()
  height?: FilterProps['height'] = undefined;
  @Input()
  filterUnits?: FilterProps['filterUnits'] = undefined;
  @Input()
  primitiveUnits?: FilterProps['primitiveUnits'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FilterElement;
  override readonly Kept = Filter.Kept;
}
export default Filter;
