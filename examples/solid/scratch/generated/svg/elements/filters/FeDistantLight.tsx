import { asChild } from '../../ported-props';
import { type NumberProp } from '../../lib/extract/types';
import { warnUnimplementedFilter } from '../../lib/util';
export interface FeDistantLightProps {
  azimuth?: NumberProp;
  elevation?: NumberProp;
}
const FeDistantLight = (props: FeDistantLightProps) => {
  warnUnimplementedFilter();
  return asChild(props);
};
export default FeDistantLight;
