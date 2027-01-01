import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { keptElement } from '@symbiote-native/solid/port-runtime';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import extractText from '../lib/extract/extractText';
import extractProps, { propsAndStyles } from '../lib/extract/extractProps';
import extractTransform from '../../core/lib/extract/extractTransform';
import type {
  ColumnMajorTransformMatrix,
  NumberArray,
  NumberProp,
  TextSpecificProps,
} from '../../core/lib/extract/types';
import { pickNotNil } from '../../core/lib/util';
import Shape from './Shape';
import './TSpan';
import '../fabric/TextNativeComponent';
export interface TextProps extends TextSpecificProps {
  children?: JSX.Element;
  x?: NumberArray;
  y?: NumberArray;
  dx?: NumberArray;
  dy?: NumberArray;
  rotate?: NumberArray;
  opacity?: NumberProp;
  inlineSize?: NumberProp;
}
export class TextElement extends Shape<TextProps> {
  static displayName = 'Text';
  override setNativeProps = (
    props: TextProps & {
      matrix?: ColumnMajorTransformMatrix;
      style?: [] | unknown;
    },
  ) => {
    const matrix = props && !props.matrix && extractTransform(props);
    if (matrix) {
      props.matrix = matrix;
    }
    const prop = propsAndStyles(props);
    Object.assign(prop, pickNotNil(extractText(prop, true)));
    this.root && this.root.setNativeProps(prop);
  };
  render() {
    const prop = propsAndStyles(this.props);
    const props = extractProps(
      {
        ...prop,
        x: null,
        y: null,
      },
      this,
    );
    Object.assign(props, extractText(prop, true));
    props.ref = this.refMethod as (instance: PortedComponent | null) => void;
    return this.drawn({
      type: 'RNSVGText',
      props: {
        ...props,
      },
    });
  }
}
const Text = keptElement(TextElement);
export default Text;
