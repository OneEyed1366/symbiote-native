import { keptElement } from '@symbiote-native/solid/port-runtime';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import extractTransform from '../../core/lib/extract/extractTransform';
import extractViewBox from '../../core/lib/extract/extractViewBox';
import type { NumberProp, TransformProps, Units } from '../../core/lib/extract/types';
import units from '../../core/lib/units';
import Shape from './Shape';
import '../fabric/PatternNativeComponent';
import type { NativeMethods } from 'react-native';
export interface PatternProps extends TransformProps {
  children?: JSX.Element;
  id?: string;
  x?: NumberProp;
  y?: NumberProp;
  width?: NumberProp;
  height?: NumberProp;
  patternTransform?: TransformProps['transform'];
  patternUnits?: Units;
  patternContentUnits?: Units;
  viewBox?: string;
  preserveAspectRatio?: string;
}
export class PatternElement extends Shape<PatternProps> {
  static displayName = 'Pattern';
  static override defaultProps = {
    x: '0%',
    y: '0%',
    width: '100%',
    height: '100%',
  };
  render() {
    const { props } = this;
    const {
      patternTransform,
      transform,
      id,
      x,
      y,
      width,
      height,
      patternUnits,
      patternContentUnits,
      children,
      viewBox,
      preserveAspectRatio,
    } = props;
    const matrix = extractTransform(patternTransform || transform || props);
    const patternProps = {
      x,
      y,
      width,
      height,
      name: id,
      matrix,
      patternTransform: matrix,
      patternUnits: (patternUnits && units[patternUnits]) || 0,
      patternContentUnits: patternContentUnits ? units[patternContentUnits] : 1,
    };
    return this.drawn({
      type: 'RNSVGPattern',
      props: {
        ref: ref =>
          this.refMethod(ref as (PatternElement & NativeMethods) | null),
        ...patternProps,
        ...extractViewBox({
          viewBox,
          preserveAspectRatio,
        }),
      },
      children: children,
    });
  }
}
const Pattern = keptElement(PatternElement);
export default Pattern;
