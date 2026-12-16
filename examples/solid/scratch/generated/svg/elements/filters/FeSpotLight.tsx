import { asChild } from '../../ported-props';
import { type NumberProp } from '../../lib/extract/types';
import { warnUnimplementedFilter } from '../../lib/util';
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
