import { keptElement } from '@symbiote-native/solid/port-runtime';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { type NativeMethods } from 'react-native';
import '../../fabric/FilterNativeComponent';
import { type NumberProp, type Units } from '../../../core/lib/extract/types';
import Shape from '../Shape';
export interface FilterProps {
  children?: JSX.Element;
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
const Filter = keptElement(FilterElement);
export default Filter;
