import { keptElement } from '@symbiote-native/solid/port-runtime';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { extract } from '../lib/extract/extractProps';
import Shape from './Shape';
import '../fabric/ClipPathNativeComponent';
export interface ClipPathProps {
  children?: JSX.Element;
  id?: string;
}
export class ClipPathElement extends Shape<ClipPathProps> {
  static displayName = 'ClipPath';
  render() {
    const { props } = this;
    return this.drawn({
      type: 'RNSVGClipPath',
      props: {
        ref: this.refMethod,
        ...extract(this, props),
      },
      children: props.children,
    });
  }
}
const ClipPath = keptElement(ClipPathElement);
export default ClipPath;
