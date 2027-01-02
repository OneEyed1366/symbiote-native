import { keptElement } from '@symbiote-native/solid/port-runtime';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { withoutXY } from '../lib/extract/extractProps';
import type {
  CommonPathProps,
  MaskType,
  NumberProp,
  Units,
} from '../../core/lib/extract/types';
import units from '../../core/lib/units';
import Shape from './Shape';
import '../fabric/MaskNativeComponent';
import type { NativeMethods } from 'react-native';
import { maskType } from '../../core/lib/maskType';
export interface MaskProps extends CommonPathProps {
  children?: JSX.Element;
  id?: string;
  x?: NumberProp;
  y?: NumberProp;
  width?: NumberProp;
  height?: NumberProp;
  maskUnits?: Units;
  maskContentUnits?: Units;
  maskType?: MaskType;
  style?: {
    maskType: MaskType;
  };
}
export class MaskElement extends Shape<MaskProps> {
  static displayName = 'Mask';
  static override defaultProps = {
    x: '0%',
    y: '0%',
    width: '100%',
    height: '100%',
  };
  render() {
    const { props } = this;
    const {
      x,
      y,
      width,
      height,
      maskUnits,
      maskContentUnits,
      children,
      style,
    } = props;
    const maskProps = {
      x,
      y,
      width,
      height,
      maskUnits: maskUnits !== undefined ? units[maskUnits] : 0,
      maskContentUnits:
        maskContentUnits !== undefined ? units[maskContentUnits] : 1,
      maskType: maskType[props?.maskType || style?.maskType || 'luminance'],
    };
    return this.drawn({
      type: 'RNSVGMask',
      props: {
        ref: ref => this.refMethod(ref as (MaskElement & NativeMethods) | null),
        ...withoutXY(this, props),
        ...maskProps,
      },
      children: children,
    });
  }
}
const Mask = keptElement(MaskElement);
export default Mask;
