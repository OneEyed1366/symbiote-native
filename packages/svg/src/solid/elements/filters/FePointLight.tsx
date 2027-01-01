import { asChild } from '@symbiote-native/solid/port-runtime';
import { type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
export interface FePointLightProps {
  x?: NumberProp;
  y?: NumberProp;
  z?: NumberProp;
}
const FePointLight = (props: FePointLightProps) => {
  warnUnimplementedFilter();
  return asChild(props);
};
export default FePointLight;
