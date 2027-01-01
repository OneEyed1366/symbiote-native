import { keptElement } from '@symbiote-native/solid/port-runtime';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import extractViewBox from '../../core/lib/extract/extractViewBox';
import Shape from './Shape';
import '../fabric/SymbolNativeComponent';
import type { NumberProp } from '../../core/lib/extract/types';
import type { NativeMethods } from 'react-native';
export interface SymbolProps {
  children?: JSX.Element;
  id?: string;
  viewBox?: string;
  preserveAspectRatio?: string;
  opacity?: NumberProp;
}
export class SymbolElement extends Shape<SymbolProps> {
  static displayName = 'Symbol';
  render() {
    const { props } = this;
    const { id, children } = props;
    const symbolProps = {
      name: id,
    };
    return this.drawn({
      type: 'RNSVGSymbol',
      props: {
        ref: ref => this.refMethod(ref as Shape<SymbolProps> & NativeMethods),
        ...symbolProps,
        ...extractViewBox(props),
      },
      children: children,
    });
  }
}
const Symbol = keptElement(SymbolElement);
export default Symbol;
