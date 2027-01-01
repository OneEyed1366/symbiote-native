import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { extract } from '../lib/extract/extractProps';
import Shape from './Shape';
import '../fabric/PathNativeComponent';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import type { NativeMethods } from 'react-native';
export interface PathProps extends CommonPathProps {
  d?: string;
  opacity?: NumberProp;
}
export class PathElement extends Shape<PathProps> {
  static displayName = 'Path';
  render() {
    const { props } = this;
    const { d } = props;
    const pathProps = {
      ...extract(this, props),
      d,
    };
    return this.drawn({
      type: 'RNSVGPath',
      props: {
        ref: ref => this.refMethod(ref as (PathElement & NativeMethods) | null),
        ...pathProps,
      },
    });
  }
}
@Component({
  selector: 'Path',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class Path extends KeptComponent {
  @Input()
  color?: PathProps['color'] = undefined;
  @Input()
  fill?: PathProps['fill'] = undefined;
  @Input()
  fillOpacity?: PathProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: PathProps['fillRule'] = undefined;
  @Input()
  stroke?: PathProps['stroke'] = undefined;
  @Input()
  strokeWidth?: PathProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: PathProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: PathProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: PathProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: PathProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: PathProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: PathProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: PathProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: PathProps['clipRule'] = undefined;
  @Input()
  clipPath?: PathProps['clipPath'] = undefined;
  @Input()
  translate?: PathProps['translate'] = undefined;
  @Input()
  translateX?: PathProps['translateX'] = undefined;
  @Input()
  translateY?: PathProps['translateY'] = undefined;
  @Input()
  origin?: PathProps['origin'] = undefined;
  @Input()
  originX?: PathProps['originX'] = undefined;
  @Input()
  originY?: PathProps['originY'] = undefined;
  @Input()
  scale?: PathProps['scale'] = undefined;
  @Input()
  scaleX?: PathProps['scaleX'] = undefined;
  @Input()
  scaleY?: PathProps['scaleY'] = undefined;
  @Input()
  skew?: PathProps['skew'] = undefined;
  @Input()
  skewX?: PathProps['skewX'] = undefined;
  @Input()
  skewY?: PathProps['skewY'] = undefined;
  @Input()
  rotation?: PathProps['rotation'] = undefined;
  @Input()
  x?: PathProps['x'] = undefined;
  @Input()
  y?: PathProps['y'] = undefined;
  @Input()
  transform?: PathProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: PathProps['onStartShouldSetResponder'] =
    undefined;
  @Input()
  onStartShouldSetResponderCapture?: PathProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: PathProps['onMoveShouldSetResponder'] = undefined;
  @Input()
  onMoveShouldSetResponderCapture?: PathProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: PathProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: PathProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: PathProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: PathProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: PathProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: PathProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: PathProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: PathProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: PathProps['pointerEvents'] = undefined;
  @Input()
  disabled?: PathProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: PathProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: PathProps['onPress'] = undefined;
  @Input()
  onPressIn?: PathProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: PathProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: PathProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: PathProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: PathProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: PathProps['delayLongPress'] = undefined;
  @Input()
  id?: PathProps['id'] = undefined;
  @Input()
  marker?: PathProps['marker'] = undefined;
  @Input()
  markerStart?: PathProps['markerStart'] = undefined;
  @Input()
  markerMid?: PathProps['markerMid'] = undefined;
  @Input()
  markerEnd?: PathProps['markerEnd'] = undefined;
  @Input()
  mask?: PathProps['mask'] = undefined;
  @Input()
  filter?: PathProps['filter'] = undefined;
  @Input()
  onLayout?: PathProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: PathProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: PathProps['accessible'] = undefined;
  @Input()
  testID?: PathProps['testID'] = undefined;
  @Input()
  d?: PathProps['d'] = undefined;
  @Input()
  opacity?: PathProps['opacity'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = PathElement;
  override readonly Kept = Path.Kept;
}
export default Path;
