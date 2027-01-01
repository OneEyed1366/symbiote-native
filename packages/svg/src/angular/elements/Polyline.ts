import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import Path from './Path';
import { type PathElement } from './Path';
import Shape from './Shape';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import extractPolyPoints from '../../core/lib/extract/extractPolyPoints';
export interface PolylineProps extends CommonPathProps {
  opacity?: NumberProp;
  points?: string | ReadonlyArray<NumberProp>;
}
export class PolylineElement extends Shape<PolylineProps> {
  static displayName = 'Polyline';
  static override defaultProps = {
    points: '',
  };
  override setNativeProps = (
    props: PolylineProps & {
      d?: string;
    },
  ) => {
    const { points } = props;
    if (points) {
      props.d = `M${extractPolyPoints(points)}`;
    }
    this.root && this.root.setNativeProps(props);
  };
  render() {
    const { props } = this;
    const { points } = props;
    return this.drawn({
      type: Path,
      props: {
        ref: this.refMethod as (instance: PathElement | null) => void,
        d: points && `M${extractPolyPoints(points)}`,
        ...props,
      },
    });
  }
}
@Component({
  selector: 'Polyline',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class Polyline extends KeptComponent {
  @Input()
  color?: PolylineProps['color'] = undefined;
  @Input()
  fill?: PolylineProps['fill'] = undefined;
  @Input()
  fillOpacity?: PolylineProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: PolylineProps['fillRule'] = undefined;
  @Input()
  stroke?: PolylineProps['stroke'] = undefined;
  @Input()
  strokeWidth?: PolylineProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: PolylineProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: PolylineProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: PolylineProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: PolylineProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: PolylineProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: PolylineProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: PolylineProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: PolylineProps['clipRule'] = undefined;
  @Input()
  clipPath?: PolylineProps['clipPath'] = undefined;
  @Input()
  translate?: PolylineProps['translate'] = undefined;
  @Input()
  translateX?: PolylineProps['translateX'] = undefined;
  @Input()
  translateY?: PolylineProps['translateY'] = undefined;
  @Input()
  origin?: PolylineProps['origin'] = undefined;
  @Input()
  originX?: PolylineProps['originX'] = undefined;
  @Input()
  originY?: PolylineProps['originY'] = undefined;
  @Input()
  scale?: PolylineProps['scale'] = undefined;
  @Input()
  scaleX?: PolylineProps['scaleX'] = undefined;
  @Input()
  scaleY?: PolylineProps['scaleY'] = undefined;
  @Input()
  skew?: PolylineProps['skew'] = undefined;
  @Input()
  skewX?: PolylineProps['skewX'] = undefined;
  @Input()
  skewY?: PolylineProps['skewY'] = undefined;
  @Input()
  rotation?: PolylineProps['rotation'] = undefined;
  @Input()
  x?: PolylineProps['x'] = undefined;
  @Input()
  y?: PolylineProps['y'] = undefined;
  @Input()
  transform?: PolylineProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: PolylineProps['onStartShouldSetResponder'] =
    undefined;
  @Input()
  onStartShouldSetResponderCapture?: PolylineProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: PolylineProps['onMoveShouldSetResponder'] =
    undefined;
  @Input()
  onMoveShouldSetResponderCapture?: PolylineProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: PolylineProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: PolylineProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: PolylineProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: PolylineProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: PolylineProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: PolylineProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: PolylineProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: PolylineProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: PolylineProps['pointerEvents'] = undefined;
  @Input()
  disabled?: PolylineProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: PolylineProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: PolylineProps['onPress'] = undefined;
  @Input()
  onPressIn?: PolylineProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: PolylineProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: PolylineProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: PolylineProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: PolylineProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: PolylineProps['delayLongPress'] = undefined;
  @Input()
  id?: PolylineProps['id'] = undefined;
  @Input()
  marker?: PolylineProps['marker'] = undefined;
  @Input()
  markerStart?: PolylineProps['markerStart'] = undefined;
  @Input()
  markerMid?: PolylineProps['markerMid'] = undefined;
  @Input()
  markerEnd?: PolylineProps['markerEnd'] = undefined;
  @Input()
  mask?: PolylineProps['mask'] = undefined;
  @Input()
  filter?: PolylineProps['filter'] = undefined;
  @Input()
  onLayout?: PolylineProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: PolylineProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: PolylineProps['accessible'] = undefined;
  @Input()
  testID?: PolylineProps['testID'] = undefined;
  @Input()
  opacity?: PolylineProps['opacity'] = undefined;
  @Input()
  points?: PolylineProps['points'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = PolylineElement;
  override readonly Kept = Polyline.Kept;
}
export default Polyline;
