import { asChild } from '../../ported-props';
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
