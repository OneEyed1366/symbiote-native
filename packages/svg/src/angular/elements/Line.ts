import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { extract } from '../lib/extract/extractProps';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/LineNativeComponent';
import type { NativeMethods } from 'react-native';
export interface LineProps extends CommonPathProps {
  opacity?: NumberProp;
  x1?: NumberProp;
  x2?: NumberProp;
  y1?: NumberProp;
  y2?: NumberProp;
}
export class LineElement extends Shape<LineProps> {
  static displayName = 'Line';
  static override defaultProps = {
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 0,
  };
  render() {
    const { props } = this;
    const { x1, y1, x2, y2 } = props;
    const lineProps = {
      ...extract(this, props),
      x1,
      y1,
      x2,
      y2,
    };
    return this.drawn({
      type: 'RNSVGLine',
      props: {
        ref: ref => this.refMethod(ref as (LineElement & NativeMethods) | null),
        ...lineProps,
      },
    });
  }
}
@Component({
  selector: 'Line',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class Line extends KeptComponent {
  @Input()
  color?: LineProps['color'] = undefined;
  @Input()
  fill?: LineProps['fill'] = undefined;
  @Input()
  fillOpacity?: LineProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: LineProps['fillRule'] = undefined;
  @Input()
  stroke?: LineProps['stroke'] = undefined;
  @Input()
  strokeWidth?: LineProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: LineProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: LineProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: LineProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: LineProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: LineProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: LineProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: LineProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: LineProps['clipRule'] = undefined;
  @Input()
  clipPath?: LineProps['clipPath'] = undefined;
  @Input()
  translate?: LineProps['translate'] = undefined;
  @Input()
  translateX?: LineProps['translateX'] = undefined;
  @Input()
  translateY?: LineProps['translateY'] = undefined;
  @Input()
  origin?: LineProps['origin'] = undefined;
  @Input()
  originX?: LineProps['originX'] = undefined;
  @Input()
  originY?: LineProps['originY'] = undefined;
  @Input()
  scale?: LineProps['scale'] = undefined;
  @Input()
  scaleX?: LineProps['scaleX'] = undefined;
  @Input()
  scaleY?: LineProps['scaleY'] = undefined;
  @Input()
  skew?: LineProps['skew'] = undefined;
  @Input()
  skewX?: LineProps['skewX'] = undefined;
  @Input()
  skewY?: LineProps['skewY'] = undefined;
  @Input()
  rotation?: LineProps['rotation'] = undefined;
  @Input()
  x?: LineProps['x'] = undefined;
  @Input()
  y?: LineProps['y'] = undefined;
  @Input()
  transform?: LineProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: LineProps['onStartShouldSetResponder'] =
    undefined;
  @Input()
  onStartShouldSetResponderCapture?: LineProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: LineProps['onMoveShouldSetResponder'] = undefined;
  @Input()
  onMoveShouldSetResponderCapture?: LineProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: LineProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: LineProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: LineProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: LineProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: LineProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: LineProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: LineProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: LineProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: LineProps['pointerEvents'] = undefined;
  @Input()
  disabled?: LineProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: LineProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: LineProps['onPress'] = undefined;
  @Input()
  onPressIn?: LineProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: LineProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: LineProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: LineProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: LineProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: LineProps['delayLongPress'] = undefined;
  @Input()
  id?: LineProps['id'] = undefined;
  @Input()
  marker?: LineProps['marker'] = undefined;
  @Input()
  markerStart?: LineProps['markerStart'] = undefined;
  @Input()
  markerMid?: LineProps['markerMid'] = undefined;
  @Input()
  markerEnd?: LineProps['markerEnd'] = undefined;
  @Input()
  mask?: LineProps['mask'] = undefined;
  @Input()
  filter?: LineProps['filter'] = undefined;
  @Input()
  onLayout?: LineProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: LineProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: LineProps['accessible'] = undefined;
  @Input()
  testID?: LineProps['testID'] = undefined;
  @Input()
  opacity?: LineProps['opacity'] = undefined;
  @Input()
  x1?: LineProps['x1'] = undefined;
  @Input()
  x2?: LineProps['x2'] = undefined;
  @Input()
  y1?: LineProps['y1'] = undefined;
  @Input()
  y2?: LineProps['y2'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = LineElement;
  override readonly Kept = Line.Kept;
}
export default Line;
