import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import extractProps, { propsAndStyles } from '../lib/extract/extractProps';
import extractTransform from '../../core/lib/extract/extractTransform';
import type { TextChild } from '../lib/extract/extractText';
import extractText, { setTSpan } from '../lib/extract/extractText';
import { pickNotNil } from '../../core/lib/util';
import Shape from './Shape';
import type {
  ColumnMajorTransformMatrix,
  CommonPathProps,
  FontProps,
  NumberArray,
  NumberProp,
} from '../../core/lib/extract/types';
import '../fabric/TSpanNativeComponent';
export interface TSpanProps extends CommonPathProps, FontProps {
  children?: TextChild;
  x?: NumberArray;
  y?: NumberArray;
  dx?: NumberArray;
  dy?: NumberArray;
  rotate?: NumberArray;
  inlineSize?: NumberProp;
}
export class TSpanElement extends Shape<TSpanProps> {
  static displayName = 'TSpan';
  override setNativeProps = (
    props: TSpanProps & {
      matrix?: ColumnMajorTransformMatrix;
      style?: [] | unknown;
    },
  ) => {
    const matrix = !props.matrix && extractTransform(props);
    if (matrix) {
      props.matrix = matrix;
    }
    const prop = propsAndStyles(props);
    Object.assign(prop, pickNotNil(extractText(prop, false)));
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
    Object.assign(props, extractText(prop, false));
    props.ref = this.refMethod as (instance: PortedComponent | null) => void;
    return this.drawn({
      type: 'RNSVGTSpan',
      props: {
        ...props,
      },
    });
  }
}
@Component({
  selector: 'TSpan',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class TSpan extends KeptComponent {
  @Input()
  color?: TSpanProps['color'] = undefined;
  @Input()
  fill?: TSpanProps['fill'] = undefined;
  @Input()
  fillOpacity?: TSpanProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: TSpanProps['fillRule'] = undefined;
  @Input()
  stroke?: TSpanProps['stroke'] = undefined;
  @Input()
  strokeWidth?: TSpanProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: TSpanProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: TSpanProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: TSpanProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: TSpanProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: TSpanProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: TSpanProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: TSpanProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: TSpanProps['clipRule'] = undefined;
  @Input()
  clipPath?: TSpanProps['clipPath'] = undefined;
  @Input()
  translate?: TSpanProps['translate'] = undefined;
  @Input()
  translateX?: TSpanProps['translateX'] = undefined;
  @Input()
  translateY?: TSpanProps['translateY'] = undefined;
  @Input()
  origin?: TSpanProps['origin'] = undefined;
  @Input()
  originX?: TSpanProps['originX'] = undefined;
  @Input()
  originY?: TSpanProps['originY'] = undefined;
  @Input()
  scale?: TSpanProps['scale'] = undefined;
  @Input()
  scaleX?: TSpanProps['scaleX'] = undefined;
  @Input()
  scaleY?: TSpanProps['scaleY'] = undefined;
  @Input()
  skew?: TSpanProps['skew'] = undefined;
  @Input()
  skewX?: TSpanProps['skewX'] = undefined;
  @Input()
  skewY?: TSpanProps['skewY'] = undefined;
  @Input()
  rotation?: TSpanProps['rotation'] = undefined;
  @Input()
  x?: TSpanProps['x'] = undefined;
  @Input()
  y?: TSpanProps['y'] = undefined;
  @Input()
  transform?: TSpanProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: TSpanProps['onStartShouldSetResponder'] =
    undefined;
  @Input()
  onStartShouldSetResponderCapture?: TSpanProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: TSpanProps['onMoveShouldSetResponder'] = undefined;
  @Input()
  onMoveShouldSetResponderCapture?: TSpanProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: TSpanProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: TSpanProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: TSpanProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: TSpanProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: TSpanProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: TSpanProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: TSpanProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: TSpanProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: TSpanProps['pointerEvents'] = undefined;
  @Input()
  disabled?: TSpanProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: TSpanProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: TSpanProps['onPress'] = undefined;
  @Input()
  onPressIn?: TSpanProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: TSpanProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: TSpanProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: TSpanProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: TSpanProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: TSpanProps['delayLongPress'] = undefined;
  @Input()
  id?: TSpanProps['id'] = undefined;
  @Input()
  marker?: TSpanProps['marker'] = undefined;
  @Input()
  markerStart?: TSpanProps['markerStart'] = undefined;
  @Input()
  markerMid?: TSpanProps['markerMid'] = undefined;
  @Input()
  markerEnd?: TSpanProps['markerEnd'] = undefined;
  @Input()
  mask?: TSpanProps['mask'] = undefined;
  @Input()
  filter?: TSpanProps['filter'] = undefined;
  @Input()
  onLayout?: TSpanProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: TSpanProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: TSpanProps['accessible'] = undefined;
  @Input()
  testID?: TSpanProps['testID'] = undefined;
  @Input()
  fontStyle?: TSpanProps['fontStyle'] = undefined;
  @Input()
  fontVariant?: TSpanProps['fontVariant'] = undefined;
  @Input()
  fontWeight?: TSpanProps['fontWeight'] = undefined;
  @Input()
  fontStretch?: TSpanProps['fontStretch'] = undefined;
  @Input()
  fontSize?: TSpanProps['fontSize'] = undefined;
  @Input()
  fontFamily?: TSpanProps['fontFamily'] = undefined;
  @Input()
  textAnchor?: TSpanProps['textAnchor'] = undefined;
  @Input()
  textDecoration?: TSpanProps['textDecoration'] = undefined;
  @Input()
  letterSpacing?: TSpanProps['letterSpacing'] = undefined;
  @Input()
  wordSpacing?: TSpanProps['wordSpacing'] = undefined;
  @Input()
  kerning?: TSpanProps['kerning'] = undefined;
  @Input()
  fontFeatureSettings?: TSpanProps['fontFeatureSettings'] = undefined;
  @Input()
  fontVariantLigatures?: TSpanProps['fontVariantLigatures'] = undefined;
  @Input()
  fontVariationSettings?: TSpanProps['fontVariationSettings'] = undefined;
  @Input()
  font?: TSpanProps['font'] = undefined;
  @Input()
  dx?: TSpanProps['dx'] = undefined;
  @Input()
  dy?: TSpanProps['dy'] = undefined;
  @Input()
  rotate?: TSpanProps['rotate'] = undefined;
  @Input()
  inlineSize?: TSpanProps['inlineSize'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = TSpanElement;
  override readonly Kept = TSpan.Kept;
}
export default TSpan;
setTSpan(TSpan);
