import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, TemplateRef } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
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
  children?:
    | TemplateRef<unknown>
    | {
        type: string | object;
        props: object;
        children?: unknown;
      }
    | (
        | TemplateRef<unknown>
        | {
            type: string | object;
            props: object;
            children?: unknown;
          }
      )[]
    | undefined;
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
@Component({
  selector: 'Text',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class Text extends KeptComponent {
  @Input()
  color?: TextProps['color'] = undefined;
  @Input()
  fill?: TextProps['fill'] = undefined;
  @Input()
  fillOpacity?: TextProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: TextProps['fillRule'] = undefined;
  @Input()
  stroke?: TextProps['stroke'] = undefined;
  @Input()
  strokeWidth?: TextProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: TextProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: TextProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: TextProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: TextProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: TextProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: TextProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: TextProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: TextProps['clipRule'] = undefined;
  @Input()
  clipPath?: TextProps['clipPath'] = undefined;
  @Input()
  translate?: TextProps['translate'] = undefined;
  @Input()
  translateX?: TextProps['translateX'] = undefined;
  @Input()
  translateY?: TextProps['translateY'] = undefined;
  @Input()
  origin?: TextProps['origin'] = undefined;
  @Input()
  originX?: TextProps['originX'] = undefined;
  @Input()
  originY?: TextProps['originY'] = undefined;
  @Input()
  scale?: TextProps['scale'] = undefined;
  @Input()
  scaleX?: TextProps['scaleX'] = undefined;
  @Input()
  scaleY?: TextProps['scaleY'] = undefined;
  @Input()
  skew?: TextProps['skew'] = undefined;
  @Input()
  skewX?: TextProps['skewX'] = undefined;
  @Input()
  skewY?: TextProps['skewY'] = undefined;
  @Input()
  rotation?: TextProps['rotation'] = undefined;
  @Input()
  x?: TextProps['x'] = undefined;
  @Input()
  y?: TextProps['y'] = undefined;
  @Input()
  transform?: TextProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: TextProps['onStartShouldSetResponder'] =
    undefined;
  @Input()
  onStartShouldSetResponderCapture?: TextProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: TextProps['onMoveShouldSetResponder'] = undefined;
  @Input()
  onMoveShouldSetResponderCapture?: TextProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: TextProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: TextProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: TextProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: TextProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: TextProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: TextProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: TextProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: TextProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: TextProps['pointerEvents'] = undefined;
  @Input()
  disabled?: TextProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: TextProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: TextProps['onPress'] = undefined;
  @Input()
  onPressIn?: TextProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: TextProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: TextProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: TextProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: TextProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: TextProps['delayLongPress'] = undefined;
  @Input()
  id?: TextProps['id'] = undefined;
  @Input()
  marker?: TextProps['marker'] = undefined;
  @Input()
  markerStart?: TextProps['markerStart'] = undefined;
  @Input()
  markerMid?: TextProps['markerMid'] = undefined;
  @Input()
  markerEnd?: TextProps['markerEnd'] = undefined;
  @Input()
  mask?: TextProps['mask'] = undefined;
  @Input()
  filter?: TextProps['filter'] = undefined;
  @Input()
  onLayout?: TextProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: TextProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: TextProps['accessible'] = undefined;
  @Input()
  testID?: TextProps['testID'] = undefined;
  @Input()
  fontStyle?: TextProps['fontStyle'] = undefined;
  @Input()
  fontVariant?: TextProps['fontVariant'] = undefined;
  @Input()
  fontWeight?: TextProps['fontWeight'] = undefined;
  @Input()
  fontStretch?: TextProps['fontStretch'] = undefined;
  @Input()
  fontSize?: TextProps['fontSize'] = undefined;
  @Input()
  fontFamily?: TextProps['fontFamily'] = undefined;
  @Input()
  textAnchor?: TextProps['textAnchor'] = undefined;
  @Input()
  textDecoration?: TextProps['textDecoration'] = undefined;
  @Input()
  letterSpacing?: TextProps['letterSpacing'] = undefined;
  @Input()
  wordSpacing?: TextProps['wordSpacing'] = undefined;
  @Input()
  kerning?: TextProps['kerning'] = undefined;
  @Input()
  fontFeatureSettings?: TextProps['fontFeatureSettings'] = undefined;
  @Input()
  fontVariantLigatures?: TextProps['fontVariantLigatures'] = undefined;
  @Input()
  fontVariationSettings?: TextProps['fontVariationSettings'] = undefined;
  @Input()
  font?: TextProps['font'] = undefined;
  @Input()
  alignmentBaseline?: TextProps['alignmentBaseline'] = undefined;
  @Input()
  baselineShift?: TextProps['baselineShift'] = undefined;
  @Input()
  verticalAlign?: TextProps['verticalAlign'] = undefined;
  @Input()
  lengthAdjust?: TextProps['lengthAdjust'] = undefined;
  @Input()
  textLength?: TextProps['textLength'] = undefined;
  @Input()
  fontData?: TextProps['fontData'] = undefined;
  @Input()
  dx?: TextProps['dx'] = undefined;
  @Input()
  dy?: TextProps['dy'] = undefined;
  @Input()
  rotate?: TextProps['rotate'] = undefined;
  @Input()
  opacity?: TextProps['opacity'] = undefined;
  @Input()
  inlineSize?: TextProps['inlineSize'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = TextElement;
  override readonly Kept = Text.Kept;
}
export default Text;
