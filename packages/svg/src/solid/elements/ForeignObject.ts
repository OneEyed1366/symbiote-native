import { keptElement } from '@symbiote-native/solid/port-runtime';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { withoutXY } from '../lib/extract/extractProps';
import type { NumberProp } from '../../core/lib/extract/types';
import { GElement } from './G';
import '../fabric/ForeignObjectNativeComponent';
import type { NativeMethods } from 'react-native';
export interface ForeignObjectProps {
  children?: JSX.Element;
  x?: NumberProp;
  y?: NumberProp;
  width?: NumberProp;
  height?: NumberProp;
}
export class ForeignObjectElement extends GElement<ForeignObjectProps> {
  static override displayName = 'ForeignObject';
  static override defaultProps = {
    x: '0%',
    y: '0%',
    width: '100%',
    height: '100%',
  };
  override render() {
    const { props } = this;
    const { x, y, width, height, children } = props;
    const foreignObjectProps = {
      x,
      y,
      width,
      height,
    };
    return this.drawn({
      type: 'RNSVGForeignObject',
      props: {
        ref: ref =>
          this.refMethod(ref as (ForeignObjectElement & NativeMethods) | null),
        ...withoutXY(this, props),
        ...foreignObjectProps,
      },
      children: children,
    });
  }
}
const ForeignObject = keptElement(ForeignObjectElement);
export default ForeignObject;
