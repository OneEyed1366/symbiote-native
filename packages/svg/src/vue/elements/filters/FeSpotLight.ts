import { defineComponent } from '@vue/runtime-core';
import { type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
type IFeSpotLightProps = {
  x?: NumberProp;
  y?: NumberProp;
  z?: NumberProp;
  pointsAtX?: NumberProp;
  pointsAtY?: NumberProp;
  pointsAtZ?: NumberProp;
  specularExponent?: NumberProp;
  limitingConeAngle?: NumberProp;
};
export type { IFeSpotLightProps as FeSpotLightProps };
const FeSpotLight = defineComponent((_props: IFeSpotLightProps) => {
  warnUnimplementedFilter();
  return () => null;
}, {
  name: "FeSpotLight",
  props: []
});
export default FeSpotLight;
