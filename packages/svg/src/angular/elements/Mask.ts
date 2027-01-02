import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, TemplateRef } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { withoutXY } from '../lib/extract/extractProps';
import type {
  CommonPathProps,
  MaskType,
  NumberProp,
  Units,
} from '../../core/lib/extract/types';
import units from '../../core/lib/units';
import Shape from './Shape';
import '../fabric/MaskNativeComponent';
import type { NativeMethods } from 'react-native';
import { maskType } from '../../core/lib/maskType';
export interface MaskProps extends CommonPathProps {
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
  id?: string;
  x?: NumberProp;
  y?: NumberProp;
  width?: NumberProp;
  height?: NumberProp;
  maskUnits?: Units;
  maskContentUnits?: Units;
  maskType?: MaskType;
  style?: {
    maskType: MaskType;
  };
}
export class MaskElement extends Shape<MaskProps> {
  static displayName = 'Mask';
  static override defaultProps = {
    x: '0%',
    y: '0%',
    width: '100%',
    height: '100%',
  };
  render() {
    const { props } = this;
    const {
      x,
      y,
      width,
      height,
      maskUnits,
      maskContentUnits,
      children,
      style,
    } = props;
    const maskProps = {
      x,
      y,
      width,
      height,
      maskUnits: maskUnits !== undefined ? units[maskUnits] : 0,
      maskContentUnits:
        maskContentUnits !== undefined ? units[maskContentUnits] : 1,
      maskType: maskType[props?.maskType || style?.maskType || 'luminance'],
    };
    return this.drawn({
      type: 'RNSVGMask',
      props: {
        ref: ref => this.refMethod(ref as (MaskElement & NativeMethods) | null),
        ...withoutXY(this, props),
        ...maskProps,
      },
      children: children,
    });
  }
}
@Component({
  selector: 'Mask',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class Mask extends KeptComponent {
  @Input()
  color?: MaskProps['color'] = undefined;
  @Input()
  fill?: MaskProps['fill'] = undefined;
  @Input()
  fillOpacity?: MaskProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: MaskProps['fillRule'] = undefined;
  @Input()
  stroke?: MaskProps['stroke'] = undefined;
  @Input()
  strokeWidth?: MaskProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: MaskProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: MaskProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: MaskProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: MaskProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: MaskProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: MaskProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: MaskProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: MaskProps['clipRule'] = undefined;
  @Input()
  clipPath?: MaskProps['clipPath'] = undefined;
  @Input()
  translate?: MaskProps['translate'] = undefined;
  @Input()
  translateX?: MaskProps['translateX'] = undefined;
  @Input()
  translateY?: MaskProps['translateY'] = undefined;
  @Input()
  origin?: MaskProps['origin'] = undefined;
  @Input()
  originX?: MaskProps['originX'] = undefined;
  @Input()
  originY?: MaskProps['originY'] = undefined;
  @Input()
  scale?: MaskProps['scale'] = undefined;
  @Input()
  scaleX?: MaskProps['scaleX'] = undefined;
  @Input()
  scaleY?: MaskProps['scaleY'] = undefined;
  @Input()
  skew?: MaskProps['skew'] = undefined;
  @Input()
  skewX?: MaskProps['skewX'] = undefined;
  @Input()
  skewY?: MaskProps['skewY'] = undefined;
  @Input()
  rotation?: MaskProps['rotation'] = undefined;
  @Input()
  x?: MaskProps['x'] = undefined;
  @Input()
  y?: MaskProps['y'] = undefined;
  @Input()
  transform?: MaskProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: MaskProps['onStartShouldSetResponder'] =
    undefined;
  @Input()
  onStartShouldSetResponderCapture?: MaskProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: MaskProps['onMoveShouldSetResponder'] = undefined;
  @Input()
  onMoveShouldSetResponderCapture?: MaskProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: MaskProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: MaskProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: MaskProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: MaskProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: MaskProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: MaskProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: MaskProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: MaskProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: MaskProps['pointerEvents'] = undefined;
  @Input()
  disabled?: MaskProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: MaskProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: MaskProps['onPress'] = undefined;
  @Input()
  onPressIn?: MaskProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: MaskProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: MaskProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: MaskProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: MaskProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: MaskProps['delayLongPress'] = undefined;
  @Input()
  id?: MaskProps['id'] = undefined;
  @Input()
  marker?: MaskProps['marker'] = undefined;
  @Input()
  markerStart?: MaskProps['markerStart'] = undefined;
  @Input()
  markerMid?: MaskProps['markerMid'] = undefined;
  @Input()
  markerEnd?: MaskProps['markerEnd'] = undefined;
  @Input()
  mask?: MaskProps['mask'] = undefined;
  @Input()
  filter?: MaskProps['filter'] = undefined;
  @Input()
  onLayout?: MaskProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: MaskProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: MaskProps['accessible'] = undefined;
  @Input()
  testID?: MaskProps['testID'] = undefined;
  @Input()
  width?: MaskProps['width'] = undefined;
  @Input()
  height?: MaskProps['height'] = undefined;
  @Input()
  maskUnits?: MaskProps['maskUnits'] = undefined;
  @Input()
  maskContentUnits?: MaskProps['maskContentUnits'] = undefined;
  @Input()
  maskType?: MaskProps['maskType'] = undefined;
  @Input()
  style?: MaskProps['style'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = MaskElement;
  override readonly Kept = Mask.Kept;
}
export default Mask;
