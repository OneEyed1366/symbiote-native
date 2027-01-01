import { keptElement } from '@symbiote-native/solid/port-runtime';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import extractProps, { propsAndStyles } from '../lib/extract/extractProps';
import { extractFont } from '../lib/extract/extractText';
import extractTransform from '../../core/lib/extract/extractTransform';
import type {
  CommonPathProps,
  FontProps,
  NumberProp,
} from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/GroupNativeComponent';
import type { NativeMethods } from 'react-native';
export interface GProps extends CommonPathProps, FontProps {
  children?: JSX.Element;
  opacity?: NumberProp;
}
export class GElement<P> extends Shape<GProps & P> {
  static displayName = 'G';
  override setNativeProps = (
    props: GProps &
      P & {
        matrix?: number[];
      },
  ) => {
    const matrix = !props.matrix && extractTransform(props);
    if (matrix) {
      props.matrix = matrix;
    }
    this.root?.setNativeProps(props);
  };
  render() {
    const { props } = this;
    const prop = propsAndStyles(props);
    const extractedProps = extractProps(prop, this);
    const font = extractFont(prop);
    if (hasProps(font)) {
      extractedProps.font = font;
    }
    return this.drawn({
      type: 'RNSVGGroup',
      props: {
        ref: ref => this.refMethod(ref as (GElement<P> & NativeMethods) | null),
        ...extractedProps,
      },
      children: props.children,
    });
  }
}
const G = keptElement(GElement);
export default G;
const hasProps = (obj: object) => {
  for (const _ in obj) {
    return true;
  }
  return false;
};
