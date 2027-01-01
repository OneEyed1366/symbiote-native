import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { extract } from '../lib/extract/extractProps';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/CircleNativeComponent';
import type { NativeMethods } from 'react-native';
export interface CircleProps extends CommonPathProps {
  cx?: NumberProp;
  cy?: NumberProp;
  opacity?: NumberProp;
  r?: NumberProp;
}
export class CircleElement extends Shape<CircleProps> {
  static displayName = 'Circle';
  static override defaultProps = {
    cx: 0,
    cy: 0,
    r: 0,
  };
  render() {
    const { props } = this;
    const { cx, cy, r } = props;
    const circleProps = {
      ...extract(this, props),
      cx,
      cy,
      r,
    };
    return this.drawn({
      type: 'RNSVGCircle',
      props: {
        ref: ref =>
          this.refMethod(ref as (CircleElement & NativeMethods) | null),
        ...circleProps,
      },
    });
  }
}
@Component({
  selector: 'Circle',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class Circle extends KeptComponent {
  @Input()
  color?: CircleProps['color'] = undefined;
  @Input()
  fill?: CircleProps['fill'] = undefined;
  @Input()
  fillOpacity?: CircleProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: CircleProps['fillRule'] = undefined;
  @Input()
  stroke?: CircleProps['stroke'] = undefined;
  @Input()
  strokeWidth?: CircleProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: CircleProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: CircleProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: CircleProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: CircleProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: CircleProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: CircleProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: CircleProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: CircleProps['clipRule'] = undefined;
  @Input()
  clipPath?: CircleProps['clipPath'] = undefined;
  @Input()
  translate?: CircleProps['translate'] = undefined;
  @Input()
  translateX?: CircleProps['translateX'] = undefined;
  @Input()
  translateY?: CircleProps['translateY'] = undefined;
  @Input()
  origin?: CircleProps['origin'] = undefined;
  @Input()
  originX?: CircleProps['originX'] = undefined;
  @Input()
  originY?: CircleProps['originY'] = undefined;
  @Input()
  scale?: CircleProps['scale'] = undefined;
  @Input()
  scaleX?: CircleProps['scaleX'] = undefined;
  @Input()
  scaleY?: CircleProps['scaleY'] = undefined;
  @Input()
  skew?: CircleProps['skew'] = undefined;
  @Input()
  skewX?: CircleProps['skewX'] = undefined;
  @Input()
  skewY?: CircleProps['skewY'] = undefined;
  @Input()
  rotation?: CircleProps['rotation'] = undefined;
  @Input()
  x?: CircleProps['x'] = undefined;
  @Input()
  y?: CircleProps['y'] = undefined;
  @Input()
  transform?: CircleProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: CircleProps['onStartShouldSetResponder'] =
    undefined;
  @Input()
  onStartShouldSetResponderCapture?: CircleProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: CircleProps['onMoveShouldSetResponder'] =
    undefined;
  @Input()
  onMoveShouldSetResponderCapture?: CircleProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: CircleProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: CircleProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: CircleProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: CircleProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: CircleProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: CircleProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: CircleProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: CircleProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: CircleProps['pointerEvents'] = undefined;
  @Input()
  disabled?: CircleProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: CircleProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: CircleProps['onPress'] = undefined;
  @Input()
  onPressIn?: CircleProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: CircleProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: CircleProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: CircleProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: CircleProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: CircleProps['delayLongPress'] = undefined;
  @Input()
  id?: CircleProps['id'] = undefined;
  @Input()
  marker?: CircleProps['marker'] = undefined;
  @Input()
  markerStart?: CircleProps['markerStart'] = undefined;
  @Input()
  markerMid?: CircleProps['markerMid'] = undefined;
  @Input()
  markerEnd?: CircleProps['markerEnd'] = undefined;
  @Input()
  mask?: CircleProps['mask'] = undefined;
  @Input()
  filter?: CircleProps['filter'] = undefined;
  @Input()
  onLayout?: CircleProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: CircleProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: CircleProps['accessible'] = undefined;
  @Input()
  testID?: CircleProps['testID'] = undefined;
  @Input()
  cx?: CircleProps['cx'] = undefined;
  @Input()
  cy?: CircleProps['cy'] = undefined;
  @Input()
  opacity?: CircleProps['opacity'] = undefined;
  @Input()
  r?: CircleProps['r'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = CircleElement;
  override readonly Kept = Circle.Kept;
}
export default Circle;
