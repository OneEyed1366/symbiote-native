import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { extract } from '../lib/extract/extractProps';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/LineNativeComponent';
import type { NativeMethods } from 'react-native';
export interface LineProps extends CommonPathProps {
  opacity?: NumberProp;
  x1?: NumberProp;
  x2?: NumberProp;
  y1?: NumberProp;
  y2?: NumberProp;
}
export class LineElement extends Shape<LineProps> {
  static displayName = 'Line';
  static override defaultProps = {
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 0,
  };
  render() {
    const { props } = this;
    const { x1, y1, x2, y2 } = props;
    const lineProps = {
      ...extract(this, props),
      x1,
      y1,
      x2,
      y2,
    };
    return this.drawn({
      type: 'RNSVGLine',
      props: {
        ref: ref => this.refMethod(ref as (LineElement & NativeMethods) | null),
        ...lineProps,
      },
    });
  }
}
const Line = keptElement(LineElement);
export default Line;
