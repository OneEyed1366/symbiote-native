import { keptElement } from '@symbiote-native/svelte/port-runtime';
import { extract } from '../lib/extract/extractProps';
import Shape from './Shape';
import '../fabric/PathNativeComponent';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import type { NativeMethods } from 'react-native';
export interface PathProps extends CommonPathProps {
  d?: string;
  opacity?: NumberProp;
}
export class PathElement extends Shape<PathProps> {
  static displayName = 'Path';
  render() {
    const { props } = this;
    const { d } = props;
    const pathProps = {
      ...extract(this, props),
      d,
    };
    return this.drawn({
      type: 'RNSVGPath',
      props: {
        ref: ref => this.refMethod(ref as (PathElement & NativeMethods) | null),
        ...pathProps,
      },
    });
  }
}
const Path = keptElement(PathElement);
export default Path;
