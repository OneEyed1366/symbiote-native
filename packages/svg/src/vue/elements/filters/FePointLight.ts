import { defineComponent } from '@vue/runtime-core';
import { type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
type IFePointLightProps = {
  x?: NumberProp;
  y?: NumberProp;
  z?: NumberProp;
};
export type { IFePointLightProps as FePointLightProps };
const FePointLight = defineComponent((_props: IFePointLightProps) => {
  warnUnimplementedFilter();
  return () => null;
}, {
  name: "FePointLight",
  props: []
});
export default FePointLight;
