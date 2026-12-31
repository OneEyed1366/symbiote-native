import { asChild } from '../../ported-props';
import { type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
export interface FeDistantLightProps {
  azimuth?: NumberProp;
  elevation?: NumberProp;
}
const FeDistantLight = (props: FeDistantLightProps) => {
  warnUnimplementedFilter();
  return asChild(props);
};
export default FeDistantLight;
