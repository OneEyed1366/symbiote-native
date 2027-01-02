import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { defineComponent } from '@vue/runtime-core';
import type { IColorValue as ColorValue } from "@symbiote-native/vue";
import type { NumberProp } from '../../core/lib/extract/types';
export type IStopProps = {
  stopColor?: ColorValue;
  stopOpacity?: NumberProp;
  offset?: NumberProp;
  parent?: PortedComponent;
};
export type { IStopProps as StopProps };
const Stop = defineComponent((props: IStopProps, { expose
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
