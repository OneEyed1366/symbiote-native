import { defineComponent } from '@vue/runtime-core';
import { type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
export interface FeDistantLightProps {
  azimuth?: NumberProp;
  elevation?: NumberProp;
}
const FeDistantLight = defineComponent((_props: FeDistantLightProps) => {
  warnUnimplementedFilter();
  return () => null;
}, {
  name: "FeDistantLight",
  props: []
});
export default FeDistantLight;
