import { asChild } from '../../ported-props';
import { type NumberProp } from '../../lib/extract/types';
import { warnUnimplementedFilter } from '../../lib/util';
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
