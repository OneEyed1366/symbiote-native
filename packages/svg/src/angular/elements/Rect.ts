import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { withoutXY } from '../lib/extract/extractProps';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/RectNativeComponent';
import type { NativeMethods } from 'react-native';
export interface RectProps extends CommonPathProps {
  x?: NumberProp;
  y?: NumberProp;
  width?: NumberProp;
  height?: NumberProp;
  rx?: NumberProp;
  ry?: NumberProp;
  opacity?: NumberProp;
}
export class RectElement extends Shape<RectProps> {
  static displayName = 'Rect';
  static override defaultProps = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  render() {
    const { props } = this;
    const { x, y, width, height, rx, ry } = props;
    const rectProps = {
      x,
      y,
      width,
      height,
      rx,
      ry,
    };
    return this.drawn({
      type: 'RNSVGRect',
      props: {
        ref: ref => this.refMethod(ref as (RectElement & NativeMethods) | null),
        ...withoutXY(this, props),
        ...rectProps,
      },
    });
  }
}
@Component({
  selector: 'Rect',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class Rect extends KeptComponent {
  @Input()
  color?: RectProps['color'] = undefined;
  @Input()
  fill?: RectProps['fill'] = undefined;
  @Input()
  fillOpacity?: RectProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: RectProps['fillRule'] = undefined;
  @Input()
  stroke?: RectProps['stroke'] = undefined;
  @Input()
  strokeWidth?: RectProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: RectProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: RectProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: RectProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: RectProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: RectProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: RectProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: RectProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: RectProps['clipRule'] = undefined;
  @Input()
  clipPath?: RectProps['clipPath'] = undefined;
  @Input()
  translate?: RectProps['translate'] = undefined;
  @Input()
  translateX?: RectProps['translateX'] = undefined;
  @Input()
  translateY?: RectProps['translateY'] = undefined;
  @Input()
  origin?: RectProps['origin'] = undefined;
  @Input()
  originX?: RectProps['originX'] = undefined;
  @Input()
  originY?: RectProps['originY'] = undefined;
  @Input()
  scale?: RectProps['scale'] = undefined;
  @Input()
  scaleX?: RectProps['scaleX'] = undefined;
  @Input()
  scaleY?: RectProps['scaleY'] = undefined;
  @Input()
  skew?: RectProps['skew'] = undefined;
  @Input()
  skewX?: RectProps['skewX'] = undefined;
  @Input()
  skewY?: RectProps['skewY'] = undefined;
  @Input()
  rotation?: RectProps['rotation'] = undefined;
  @Input()
  x?: RectProps['x'] = undefined;
  @Input()
  y?: RectProps['y'] = undefined;
  @Input()
  transform?: RectProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: RectProps['onStartShouldSetResponder'] =
    undefined;
  @Input()
  onStartShouldSetResponderCapture?: RectProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: RectProps['onMoveShouldSetResponder'] = undefined;
  @Input()
  onMoveShouldSetResponderCapture?: RectProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: RectProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: RectProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: RectProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: RectProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: RectProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: RectProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: RectProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: RectProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: RectProps['pointerEvents'] = undefined;
  @Input()
  disabled?: RectProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: RectProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: RectProps['onPress'] = undefined;
  @Input()
  onPressIn?: RectProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: RectProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: RectProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: RectProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: RectProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: RectProps['delayLongPress'] = undefined;
  @Input()
  id?: RectProps['id'] = undefined;
  @Input()
  marker?: RectProps['marker'] = undefined;
  @Input()
  markerStart?: RectProps['markerStart'] = undefined;
  @Input()
  markerMid?: RectProps['markerMid'] = undefined;
  @Input()
  markerEnd?: RectProps['markerEnd'] = undefined;
  @Input()
  mask?: RectProps['mask'] = undefined;
  @Input()
  filter?: RectProps['filter'] = undefined;
  @Input()
  onLayout?: RectProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: RectProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: RectProps['accessible'] = undefined;
  @Input()
  testID?: RectProps['testID'] = undefined;
  @Input()
  width?: RectProps['width'] = undefined;
  @Input()
  height?: RectProps['height'] = undefined;
  @Input()
  rx?: RectProps['rx'] = undefined;
  @Input()
  ry?: RectProps['ry'] = undefined;
  @Input()
  opacity?: RectProps['opacity'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = RectElement;
  override readonly Kept = Rect.Kept;
}
export default Rect;
