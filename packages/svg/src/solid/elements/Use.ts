import { keptElement } from '@symbiote-native/solid/port-runtime';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { withoutXY } from '../lib/extract/extractProps';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import { idPattern } from '../../core/lib/util';
import Shape from './Shape';
import '../fabric/UseNativeComponent';
import type { NativeMethods } from 'react-native';
export interface UseProps extends CommonPathProps {
  children?: JSX.Element;
  xlinkHref?: string;
  href?: string;
  width?: NumberProp;
  height?: NumberProp;
  x?: NumberProp;
  y?: NumberProp;
  opacity?: NumberProp;
}
export class UseElement extends Shape<UseProps> {
  static displayName = 'Use';
  static override defaultProps = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  render() {
    const { props } = this;
    const {
      children,
      x,
      y,
      width,
      height,
      xlinkHref,
      href = xlinkHref,
    } = props;
    const matched = href && href.match(idPattern);
    const match = matched && matched[1];
    if (!match) {
      console.warn(
        'Invalid `href` prop for `Use` element, expected a href like "#id", but got: "' +
          href +
          '"',
      );
    }
    const useProps = {
      href: match ?? undefined,
      x,
      y,
      width,
      height,
    };
    return this.drawn({
      type: 'RNSVGUse',
      props: {
        ref: ref => this.refMethod(ref as (UseElement & NativeMethods) | null),
        ...withoutXY(this, props),
        ...useProps,
      },
      children: children,
    });
  }
}
const Use = keptElement(UseElement);
export default Use;
