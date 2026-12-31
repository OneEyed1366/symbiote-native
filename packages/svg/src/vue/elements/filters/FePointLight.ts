import { defineComponent } from '@vue/runtime-core';
import { type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
export interface FePointLightProps {
  x?: NumberProp;
  y?: NumberProp;
  z?: NumberProp;
}
const FePointLight = defineComponent((props: FePointLightProps, {
  slots
}) => {
  warnUnimplementedFilter();
  return () => null;
}, {
  name: "FePointLight",
  props: []
});
export default FePointLight;
