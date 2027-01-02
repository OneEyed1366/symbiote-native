import { asChild } from '@symbiote-native/solid/port-runtime';
import { type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
export interface FeSpotLightProps {
  x?: NumberProp;
  y?: NumberProp;
  z?: NumberProp;
  pointsAtX?: NumberProp;
  pointsAtY?: NumberProp;
  pointsAtZ?: NumberProp;
  specularExponent?: NumberProp;
  limitingConeAngle?: NumberProp;
}
const FeSpotLight = (props: FeSpotLightProps) => {
  warnUnimplementedFilter();
  return asChild(props);
};
export default FeSpotLight;
