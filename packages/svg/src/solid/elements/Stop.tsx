import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { asChild } from '@symbiote-native/solid/port-runtime';
import type { IColorValue as ColorValue } from "@symbiote-native/solid";
import type { NumberProp } from '../../core/lib/extract/types';
export interface StopProps {
  stopColor?: ColorValue;
  stopOpacity?: NumberProp;
  offset?: NumberProp;
  parent?: PortedComponent;
}
const Stop = (props: StopProps & {
  ref?: (handle: IStopHandle) => void;
}) => {
  const setNativeProps = () => {
    if (props.parent) {
      props.parent.forceUpdate();
    }
  };
  const handle: IStopHandle = {
    setNativeProps
  };
  props.ref?.(handle);
  return asChild(props);
};
export default Stop;
export type IStopHandle = {
  setNativeProps: () => void;
};
