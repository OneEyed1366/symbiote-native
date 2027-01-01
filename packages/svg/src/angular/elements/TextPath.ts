import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import extractTransform from '../../core/lib/extract/extractTransform';
import { withoutXY } from '../lib/extract/extractProps';
import type {
  ColumnMajorTransformMatrix,
  NumberProp,
  TextPathMethod,
  TextPathMidLine,
  TextPathSpacing,
  TextSpecificProps,
  TransformProps,
} from '../../core/lib/extract/types';
import type { TextChild } from '../lib/extract/extractText';
import extractText from '../lib/extract/extractText';
import { idPattern, pickNotNil } from '../../core/lib/util';
import Shape from './Shape';
import TSpan from './TSpan';
import '../fabric/TextPathNativeComponent';
export interface TextPathProps extends TextSpecificProps {
  children?: TextChild;
  xlinkHref?: string;
  href?: string;
  startOffset?: NumberProp;
  method?: TextPathMethod;
  spacing?: TextPathSpacing;
  midLine?: TextPathMidLine;
  side?: string;
}
export class TextPathElement extends Shape<TextPathProps> {
  static displayName = 'TextPath';
  override setNativeProps = (
    props: object & {
      matrix?: ColumnMajorTransformMatrix;
      style?: [] | unknown;
    } & TransformProps,
  ) => {
    const matrix = !props.matrix && extractTransform(props);
    if (matrix) {
      props.matrix = matrix;
    }
    Object.assign(props, pickNotNil(extractText(props, true)));
    this.root && this.root.setNativeProps(props);
  };
  render() {
    const {
      children,
      xlinkHref,
      href = xlinkHref,
      startOffset = 0,
      method,
      spacing,
      side,
      alignmentBaseline,
      midLine,
      ...prop
    } = this.props;
    const matched = href && href.match(idPattern);
    const match = matched && matched[1];
    if (match) {
      const props = withoutXY(this, prop);
      Object.assign(
        props,
        extractText(
          {
            children,
          },
          true,
        ),
        {
          href: match,
          startOffset,
          method,
          spacing,
          side,
          alignmentBaseline,
          midLine,
        },
      );
      props.ref = this.refMethod as (instance: PortedComponent | null) => void;
      return this.drawn({
        type: 'RNSVGTextPath',
        props: {
          ...props,
        },
      });
    }
    console.warn(
      'Invalid `href` prop for `TextPath` element, expected a href like "#id", but got: "' +
        href +
        '"',
    );
    return this.drawn({
      type: TSpan,
      props: {
        ref: this.refMethod as (instance: PortedComponent | null) => void,
      },
      children: children,
    });
  }
}
@Component({
  selector: 'TextPath',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class TextPath extends KeptComponent {
  @Input()
  color?: TextPathProps['color'] = undefined;
  @Input()
  fill?: TextPathProps['fill'] = undefined;
  @Input()
  fillOpacity?: TextPathProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: TextPathProps['fillRule'] = undefined;
  @Input()
  stroke?: TextPathProps['stroke'] = undefined;
  @Input()
  strokeWidth?: TextPathProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: TextPathProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: TextPathProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: TextPathProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: TextPathProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: TextPathProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: TextPathProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: TextPathProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: TextPathProps['clipRule'] = undefined;
  @Input()
  clipPath?: TextPathProps['clipPath'] = undefined;
  @Input()
  translate?: TextPathProps['translate'] = undefined;
  @Input()
  translateX?: TextPathProps['translateX'] = undefined;
  @Input()
  translateY?: TextPathProps['translateY'] = undefined;
  @Input()
  origin?: TextPathProps['origin'] = undefined;
  @Input()
  originX?: TextPathProps['originX'] = undefined;
  @Input()
  originY?: TextPathProps['originY'] = undefined;
  @Input()
  scale?: TextPathProps['scale'] = undefined;
  @Input()
  scaleX?: TextPathProps['scaleX'] = undefined;
  @Input()
  scaleY?: TextPathProps['scaleY'] = undefined;
  @Input()
  skew?: TextPathProps['skew'] = undefined;
  @Input()
  skewX?: TextPathProps['skewX'] = undefined;
  @Input()
  skewY?: TextPathProps['skewY'] = undefined;
  @Input()
  rotation?: TextPathProps['rotation'] = undefined;
  @Input()
  x?: TextPathProps['x'] = undefined;
  @Input()
  y?: TextPathProps['y'] = undefined;
  @Input()
  transform?: TextPathProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: TextPathProps['onStartShouldSetResponder'] =
    undefined;
  @Input()
  onStartShouldSetResponderCapture?: TextPathProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: TextPathProps['onMoveShouldSetResponder'] =
    undefined;
  @Input()
  onMoveShouldSetResponderCapture?: TextPathProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: TextPathProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: TextPathProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: TextPathProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: TextPathProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: TextPathProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: TextPathProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: TextPathProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: TextPathProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: TextPathProps['pointerEvents'] = undefined;
  @Input()
  disabled?: TextPathProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: TextPathProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: TextPathProps['onPress'] = undefined;
  @Input()
  onPressIn?: TextPathProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: TextPathProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: TextPathProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: TextPathProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: TextPathProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: TextPathProps['delayLongPress'] = undefined;
  @Input()
  id?: TextPathProps['id'] = undefined;
  @Input()
  marker?: TextPathProps['marker'] = undefined;
  @Input()
  markerStart?: TextPathProps['markerStart'] = undefined;
  @Input()
  markerMid?: TextPathProps['markerMid'] = undefined;
  @Input()
  markerEnd?: TextPathProps['markerEnd'] = undefined;
  @Input()
  mask?: TextPathProps['mask'] = undefined;
  @Input()
  filter?: TextPathProps['filter'] = undefined;
  @Input()
  onLayout?: TextPathProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: TextPathProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: TextPathProps['accessible'] = undefined;
  @Input()
  testID?: TextPathProps['testID'] = undefined;
  @Input()
  fontStyle?: TextPathProps['fontStyle'] = undefined;
  @Input()
  fontVariant?: TextPathProps['fontVariant'] = undefined;
  @Input()
  fontWeight?: TextPathProps['fontWeight'] = undefined;
  @Input()
  fontStretch?: TextPathProps['fontStretch'] = undefined;
  @Input()
  fontSize?: TextPathProps['fontSize'] = undefined;
  @Input()
  fontFamily?: TextPathProps['fontFamily'] = undefined;
  @Input()
  textAnchor?: TextPathProps['textAnchor'] = undefined;
  @Input()
  textDecoration?: TextPathProps['textDecoration'] = undefined;
  @Input()
  letterSpacing?: TextPathProps['letterSpacing'] = undefined;
  @Input()
  wordSpacing?: TextPathProps['wordSpacing'] = undefined;
  @Input()
  kerning?: TextPathProps['kerning'] = undefined;
  @Input()
  fontFeatureSettings?: TextPathProps['fontFeatureSettings'] = undefined;
  @Input()
  fontVariantLigatures?: TextPathProps['fontVariantLigatures'] = undefined;
  @Input()
  fontVariationSettings?: TextPathProps['fontVariationSettings'] = undefined;
  @Input()
  font?: TextPathProps['font'] = undefined;
  @Input()
  alignmentBaseline?: TextPathProps['alignmentBaseline'] = undefined;
  @Input()
  baselineShift?: TextPathProps['baselineShift'] = undefined;
  @Input()
  verticalAlign?: TextPathProps['verticalAlign'] = undefined;
  @Input()
  lengthAdjust?: TextPathProps['lengthAdjust'] = undefined;
  @Input()
  textLength?: TextPathProps['textLength'] = undefined;
  @Input()
  fontData?: TextPathProps['fontData'] = undefined;
  @Input()
  xlinkHref?: TextPathProps['xlinkHref'] = undefined;
  @Input()
  href?: TextPathProps['href'] = undefined;
  @Input()
  startOffset?: TextPathProps['startOffset'] = undefined;
  @Input()
  method?: TextPathProps['method'] = undefined;
  @Input()
  spacing?: TextPathProps['spacing'] = undefined;
  @Input()
  midLine?: TextPathProps['midLine'] = undefined;
  @Input()
  side?: TextPathProps['side'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = TextPathElement;
  override readonly Kept = TextPath.Kept;
}
export default TextPath;
