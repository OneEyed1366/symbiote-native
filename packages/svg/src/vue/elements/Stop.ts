import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { defineComponent } from '@vue/runtime-core';
import type { IColorValue as ColorValue } from "@symbiote-native/vue";
import type { NumberProp } from '../../core/lib/extract/types';
export interface StopProps {
  stopColor?: ColorValue;
  stopOpacity?: NumberProp;
  offset?: NumberProp;
  parent?: PortedComponent;
}
const Stop = defineComponent((props: StopProps, {
  slots,
  expose
}) => {
  const setNativeProps = () => {
    if (props.parent) {
      props.parent.forceUpdate();
    }
  };
  const handle: IStopHandle = {
    setNativeProps
  };
  expose(handle);
  return () => null;
}, {
  name: "Stop",
  props: ["parent"]
});
export default Stop;
export type IStopHandle = {
  setNativeProps: () => void;
};
