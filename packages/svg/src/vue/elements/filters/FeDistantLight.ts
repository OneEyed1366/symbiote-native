import { defineComponent } from '@vue/runtime-core';
import { type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
type IFeDistantLightProps = {
  azimuth?: NumberProp;
  elevation?: NumberProp;
};
export type { IFeDistantLightProps as FeDistantLightProps };
const FeDistantLight = defineComponent((_props: IFeDistantLightProps) => {
  warnUnimplementedFilter();
  return () => null;
}, {
  name: "FeDistantLight",
  props: []
});
export default FeDistantLight;
