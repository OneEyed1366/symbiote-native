import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { extract } from '../lib/extract/extractProps';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/EllipseNativeComponent';
import type { NativeMethods } from 'react-native';
export interface EllipseProps extends CommonPathProps {
  cx?: NumberProp;
  cy?: NumberProp;
  opacity?: NumberProp;
  rx?: NumberProp;
  ry?: NumberProp;
}
export class EllipseElement extends Shape<EllipseProps> {
  static displayName = 'Ellipse';
  static override defaultProps = {
    cx: 0,
    cy: 0,
    rx: 0,
    ry: 0,
  };
  render() {
    const { props } = this;
    const { cx, cy, rx, ry } = props;
    const ellipseProps = {
      ...extract(this, props),
      cx,
      cy,
      rx,
      ry,
    };
    return this.drawn({
      type: 'RNSVGEllipse',
      props: {
        ref: ref =>
          this.refMethod(ref as (EllipseElement & NativeMethods) | null),
        ...ellipseProps,
      },
    });
  }
}
const Ellipse = keptElement(EllipseElement);
export default Ellipse;
