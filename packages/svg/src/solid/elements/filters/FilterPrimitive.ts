import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { type NativeMethods } from 'react-native';
import { type NumberProp } from '../../../core/lib/extract/types';
export interface FilterPrimitiveCommonProps {
  x?: NumberProp;
  y?: NumberProp;
  width?: NumberProp;
  height?: NumberProp;
  result?: string;
}
class FilterPrimitive<P> extends PortedComponent<
  P & FilterPrimitiveCommonProps
> {
  [x: string]: unknown;
  root: (FilterPrimitive<P> & NativeMethods) | null = null;
  static defaultPrimitiveProps: ConstructorParameters<
    typeof FilterPrimitive
  >[0] = {};
  refMethod: (instance: (FilterPrimitive<P> & NativeMethods) | null) => void = (
    instance: (FilterPrimitive<P> & NativeMethods) | null,
  ) => {
    this.root = instance;
  };
  setNativeProps = (props: P) => {
    this.root?.setNativeProps(props);
  };
}
export default FilterPrimitive;
