import { defineComponent } from '@vue/runtime-core';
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
const FeSpotLight = defineComponent((props: FeSpotLightProps, {
  slots
}) => {
  warnUnimplementedFilter();
  return () => null;
}, {
  name: "FeSpotLight",
  props: []
});
export default FeSpotLight;
