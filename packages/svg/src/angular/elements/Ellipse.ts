import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { extract } from '../lib/extract/extractProps';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/EllipseNativeComponent';
import type { NativeMethods } from 'react-native';
export interface EllipseProps extends CommonPathProps {
  cx?: NumberProp;
  cy?: NumberProp;
  opacity?: NumberProp;
  rx?: NumberProp;
  ry?: NumberProp;
}
export class EllipseElement extends Shape<EllipseProps> {
  static displayName = 'Ellipse';
  static override defaultProps = {
    cx: 0,
    cy: 0,
    rx: 0,
    ry: 0,
  };
  render() {
    const { props } = this;
    const { cx, cy, rx, ry } = props;
    const ellipseProps = {
      ...extract(this, props),
      cx,
      cy,
      rx,
      ry,
    };
    return this.drawn({
      type: 'RNSVGEllipse',
      props: {
        ref: ref =>
          this.refMethod(ref as (EllipseElement & NativeMethods) | null),
        ...ellipseProps,
      },
    });
  }
}
@Component({
  selector: 'Ellipse',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class Ellipse extends KeptComponent {
  @Input()
  color?: EllipseProps['color'] = undefined;
  @Input()
  fill?: EllipseProps['fill'] = undefined;
  @Input()
  fillOpacity?: EllipseProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: EllipseProps['fillRule'] = undefined;
  @Input()
  stroke?: EllipseProps['stroke'] = undefined;
  @Input()
  strokeWidth?: EllipseProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: EllipseProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: EllipseProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: EllipseProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: EllipseProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: EllipseProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: EllipseProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: EllipseProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: EllipseProps['clipRule'] = undefined;
  @Input()
  clipPath?: EllipseProps['clipPath'] = undefined;
  @Input()
  translate?: EllipseProps['translate'] = undefined;
  @Input()
  translateX?: EllipseProps['translateX'] = undefined;
  @Input()
  translateY?: EllipseProps['translateY'] = undefined;
  @Input()
  origin?: EllipseProps['origin'] = undefined;
  @Input()
  originX?: EllipseProps['originX'] = undefined;
  @Input()
  originY?: EllipseProps['originY'] = undefined;
  @Input()
  scale?: EllipseProps['scale'] = undefined;
  @Input()
  scaleX?: EllipseProps['scaleX'] = undefined;
  @Input()
  scaleY?: EllipseProps['scaleY'] = undefined;
  @Input()
  skew?: EllipseProps['skew'] = undefined;
  @Input()
  skewX?: EllipseProps['skewX'] = undefined;
  @Input()
  skewY?: EllipseProps['skewY'] = undefined;
  @Input()
  rotation?: EllipseProps['rotation'] = undefined;
  @Input()
  x?: EllipseProps['x'] = undefined;
  @Input()
  y?: EllipseProps['y'] = undefined;
  @Input()
  transform?: EllipseProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: EllipseProps['onStartShouldSetResponder'] =
    undefined;
  @Input()
  onStartShouldSetResponderCapture?: EllipseProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: EllipseProps['onMoveShouldSetResponder'] =
    undefined;
  @Input()
  onMoveShouldSetResponderCapture?: EllipseProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: EllipseProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: EllipseProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: EllipseProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: EllipseProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: EllipseProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: EllipseProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: EllipseProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: EllipseProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: EllipseProps['pointerEvents'] = undefined;
  @Input()
  disabled?: EllipseProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: EllipseProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: EllipseProps['onPress'] = undefined;
  @Input()
  onPressIn?: EllipseProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: EllipseProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: EllipseProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: EllipseProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: EllipseProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: EllipseProps['delayLongPress'] = undefined;
  @Input()
  id?: EllipseProps['id'] = undefined;
  @Input()
  marker?: EllipseProps['marker'] = undefined;
  @Input()
  markerStart?: EllipseProps['markerStart'] = undefined;
  @Input()
  markerMid?: EllipseProps['markerMid'] = undefined;
  @Input()
  markerEnd?: EllipseProps['markerEnd'] = undefined;
  @Input()
  mask?: EllipseProps['mask'] = undefined;
  @Input()
  filter?: EllipseProps['filter'] = undefined;
  @Input()
  onLayout?: EllipseProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: EllipseProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: EllipseProps['accessible'] = undefined;
  @Input()
  testID?: EllipseProps['testID'] = undefined;
  @Input()
  cx?: EllipseProps['cx'] = undefined;
  @Input()
  cy?: EllipseProps['cy'] = undefined;
  @Input()
  opacity?: EllipseProps['opacity'] = undefined;
  @Input()
  rx?: EllipseProps['rx'] = undefined;
  @Input()
  ry?: EllipseProps['ry'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = EllipseElement;
  override readonly Kept = Ellipse.Kept;
}
export default Ellipse;
