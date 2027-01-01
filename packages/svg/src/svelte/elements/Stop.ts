import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import type { IColorValue as ColorValue } from '@symbiote-native/svelte';
import type { NumberProp } from '../../core/lib/extract/types';
export interface StopProps {
  stopColor?: ColorValue;
  stopOpacity?: NumberProp;
  offset?: NumberProp;
  parent?: PortedComponent;
}
export type IStopHandle = {
  setNativeProps: () => void;
};
export { default } from './Stop.svelte';
