import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, TemplateRef } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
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
@Component({
  selector: 'G',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class G extends KeptComponent {
  @Input()
  color?: (GProps & unknown)['color'] = undefined;
  @Input()
  fill?: (GProps & unknown)['fill'] = undefined;
  @Input()
  fillOpacity?: (GProps & unknown)['fillOpacity'] = undefined;
  @Input()
  fillRule?: (GProps & unknown)['fillRule'] = undefined;
  @Input()
  stroke?: (GProps & unknown)['stroke'] = undefined;
  @Input()
  strokeWidth?: (GProps & unknown)['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: (GProps & unknown)['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: (GProps & unknown)['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: (GProps & unknown)['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: (GProps & unknown)['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: (GProps & unknown)['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: (GProps & unknown)['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: (GProps & unknown)['vectorEffect'] = undefined;
  @Input()
  clipRule?: (GProps & unknown)['clipRule'] = undefined;
  @Input()
  clipPath?: (GProps & unknown)['clipPath'] = undefined;
  @Input()
  translate?: (GProps & unknown)['translate'] = undefined;
  @Input()
  translateX?: (GProps & unknown)['translateX'] = undefined;
  @Input()
  translateY?: (GProps & unknown)['translateY'] = undefined;
  @Input()
  origin?: (GProps & unknown)['origin'] = undefined;
  @Input()
  originX?: (GProps & unknown)['originX'] = undefined;
  @Input()
  originY?: (GProps & unknown)['originY'] = undefined;
  @Input()
  scale?: (GProps & unknown)['scale'] = undefined;
  @Input()
  scaleX?: (GProps & unknown)['scaleX'] = undefined;
  @Input()
  scaleY?: (GProps & unknown)['scaleY'] = undefined;
  @Input()
  skew?: (GProps & unknown)['skew'] = undefined;
  @Input()
  skewX?: (GProps & unknown)['skewX'] = undefined;
  @Input()
  skewY?: (GProps & unknown)['skewY'] = undefined;
  @Input()
  rotation?: (GProps & unknown)['rotation'] = undefined;
  @Input()
  x?: (GProps & unknown)['x'] = undefined;
  @Input()
  y?: (GProps & unknown)['y'] = undefined;
  @Input()
  transform?: (GProps & unknown)['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: (GProps & unknown)['onStartShouldSetResponder'] =
    undefined;
  @Input()
  onStartShouldSetResponderCapture?: (GProps &
    unknown)['onStartShouldSetResponderCapture'] = undefined;
  @Input()
  onMoveShouldSetResponder?: (GProps & unknown)['onMoveShouldSetResponder'] =
    undefined;
  @Input()
  onMoveShouldSetResponderCapture?: (GProps &
    unknown)['onMoveShouldSetResponderCapture'] = undefined;
  @Input()
  onResponderGrant?: (GProps & unknown)['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: (GProps & unknown)['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: (GProps & unknown)['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: (GProps & unknown)['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: (GProps & unknown)['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: (GProps & unknown)['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: (GProps & unknown)['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: (GProps &
    unknown)['onResponderTerminationRequest'] = undefined;
  @Input()
  pointerEvents?: (GProps & unknown)['pointerEvents'] = undefined;
  @Input()
  disabled?: (GProps & unknown)['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: (GProps & unknown)['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: (GProps & unknown)['onPress'] = undefined;
  @Input()
  onPressIn?: (GProps & unknown)['onPressIn'] = undefined;
  @Input()
  onPressOut?: (GProps & unknown)['onPressOut'] = undefined;
  @Input()
  onLongPress?: (GProps & unknown)['onLongPress'] = undefined;
  @Input()
  delayPressIn?: (GProps & unknown)['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: (GProps & unknown)['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: (GProps & unknown)['delayLongPress'] = undefined;
  @Input()
  id?: (GProps & unknown)['id'] = undefined;
  @Input()
  marker?: (GProps & unknown)['marker'] = undefined;
  @Input()
  markerStart?: (GProps & unknown)['markerStart'] = undefined;
  @Input()
  markerMid?: (GProps & unknown)['markerMid'] = undefined;
  @Input()
  markerEnd?: (GProps & unknown)['markerEnd'] = undefined;
  @Input()
  mask?: (GProps & unknown)['mask'] = undefined;
  @Input()
  filter?: (GProps & unknown)['filter'] = undefined;
  @Input()
  onLayout?: (GProps & unknown)['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: (GProps & unknown)['accessibilityLabel'] = undefined;
  @Input()
  accessible?: (GProps & unknown)['accessible'] = undefined;
  @Input()
  testID?: (GProps & unknown)['testID'] = undefined;
  @Input()
  fontStyle?: (GProps & unknown)['fontStyle'] = undefined;
  @Input()
  fontVariant?: (GProps & unknown)['fontVariant'] = undefined;
  @Input()
  fontWeight?: (GProps & unknown)['fontWeight'] = undefined;
  @Input()
  fontStretch?: (GProps & unknown)['fontStretch'] = undefined;
  @Input()
  fontSize?: (GProps & unknown)['fontSize'] = undefined;
  @Input()
  fontFamily?: (GProps & unknown)['fontFamily'] = undefined;
  @Input()
  textAnchor?: (GProps & unknown)['textAnchor'] = undefined;
  @Input()
  textDecoration?: (GProps & unknown)['textDecoration'] = undefined;
  @Input()
  letterSpacing?: (GProps & unknown)['letterSpacing'] = undefined;
  @Input()
  wordSpacing?: (GProps & unknown)['wordSpacing'] = undefined;
  @Input()
  kerning?: (GProps & unknown)['kerning'] = undefined;
  @Input()
  fontFeatureSettings?: (GProps & unknown)['fontFeatureSettings'] = undefined;
  @Input()
  fontVariantLigatures?: (GProps & unknown)['fontVariantLigatures'] = undefined;
  @Input()
  fontVariationSettings?: (GProps & unknown)['fontVariationSettings'] =
    undefined;
  @Input()
  font?: (GProps & unknown)['font'] = undefined;
  @Input()
  opacity?: (GProps & unknown)['opacity'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = GElement;
  override readonly Kept = G.Kept;
}
export default G;
const hasProps = (obj: object) => {
  for (const _ in obj) {
    return true;
  }
  return false;
};
