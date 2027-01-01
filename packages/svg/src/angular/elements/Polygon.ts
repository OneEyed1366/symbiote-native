import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import Path from './Path';
import { type PathElement } from './Path';
import Shape from './Shape';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import extractPolyPoints from '../../core/lib/extract/extractPolyPoints';
export interface PolygonProps extends CommonPathProps {
  opacity?: NumberProp;
  points?: string | ReadonlyArray<NumberProp>;
}
export class PolygonElement extends Shape<PolygonProps> {
  static displayName = 'Polygon';
  static override defaultProps = {
    points: '',
  };
  override setNativeProps = (
    props: PolygonProps & {
      d?: string;
    },
  ) => {
    const { points } = props;
    if (points) {
      props.d = `M${extractPolyPoints(points)}z`;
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
        d: points && `M${extractPolyPoints(points)}z`,
        ...props,
      },
    });
  }
}
@Component({
  selector: 'Polygon',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class Polygon extends KeptComponent {
  @Input()
  color?: PolygonProps['color'] = undefined;
  @Input()
  fill?: PolygonProps['fill'] = undefined;
  @Input()
  fillOpacity?: PolygonProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: PolygonProps['fillRule'] = undefined;
  @Input()
  stroke?: PolygonProps['stroke'] = undefined;
  @Input()
  strokeWidth?: PolygonProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: PolygonProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: PolygonProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: PolygonProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: PolygonProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: PolygonProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: PolygonProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: PolygonProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: PolygonProps['clipRule'] = undefined;
  @Input()
  clipPath?: PolygonProps['clipPath'] = undefined;
  @Input()
  translate?: PolygonProps['translate'] = undefined;
  @Input()
  translateX?: PolygonProps['translateX'] = undefined;
  @Input()
  translateY?: PolygonProps['translateY'] = undefined;
  @Input()
  origin?: PolygonProps['origin'] = undefined;
  @Input()
  originX?: PolygonProps['originX'] = undefined;
  @Input()
  originY?: PolygonProps['originY'] = undefined;
  @Input()
  scale?: PolygonProps['scale'] = undefined;
  @Input()
  scaleX?: PolygonProps['scaleX'] = undefined;
  @Input()
  scaleY?: PolygonProps['scaleY'] = undefined;
  @Input()
  skew?: PolygonProps['skew'] = undefined;
  @Input()
  skewX?: PolygonProps['skewX'] = undefined;
  @Input()
  skewY?: PolygonProps['skewY'] = undefined;
  @Input()
  rotation?: PolygonProps['rotation'] = undefined;
  @Input()
  x?: PolygonProps['x'] = undefined;
  @Input()
  y?: PolygonProps['y'] = undefined;
  @Input()
  transform?: PolygonProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: PolygonProps['onStartShouldSetResponder'] =
    undefined;
  @Input()
  onStartShouldSetResponderCapture?: PolygonProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: PolygonProps['onMoveShouldSetResponder'] =
    undefined;
  @Input()
  onMoveShouldSetResponderCapture?: PolygonProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: PolygonProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: PolygonProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: PolygonProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: PolygonProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: PolygonProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: PolygonProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: PolygonProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: PolygonProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: PolygonProps['pointerEvents'] = undefined;
  @Input()
  disabled?: PolygonProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: PolygonProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: PolygonProps['onPress'] = undefined;
  @Input()
  onPressIn?: PolygonProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: PolygonProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: PolygonProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: PolygonProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: PolygonProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: PolygonProps['delayLongPress'] = undefined;
  @Input()
  id?: PolygonProps['id'] = undefined;
  @Input()
  marker?: PolygonProps['marker'] = undefined;
  @Input()
  markerStart?: PolygonProps['markerStart'] = undefined;
  @Input()
  markerMid?: PolygonProps['markerMid'] = undefined;
  @Input()
  markerEnd?: PolygonProps['markerEnd'] = undefined;
  @Input()
  mask?: PolygonProps['mask'] = undefined;
  @Input()
  filter?: PolygonProps['filter'] = undefined;
  @Input()
  onLayout?: PolygonProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: PolygonProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: PolygonProps['accessible'] = undefined;
  @Input()
  testID?: PolygonProps['testID'] = undefined;
  @Input()
  opacity?: PolygonProps['opacity'] = undefined;
  @Input()
  points?: PolygonProps['points'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = PolygonElement;
  override readonly Kept = Polygon.Kept;
}
export default Polygon;
