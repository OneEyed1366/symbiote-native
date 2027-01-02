import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, TemplateRef } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { withoutXY } from '../lib/extract/extractProps';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import { idPattern } from '../../core/lib/util';
import Shape from './Shape';
import '../fabric/UseNativeComponent';
import type { NativeMethods } from 'react-native';
export interface UseProps extends CommonPathProps {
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
  xlinkHref?: string;
  href?: string;
  width?: NumberProp;
  height?: NumberProp;
  x?: NumberProp;
  y?: NumberProp;
  opacity?: NumberProp;
}
export class UseElement extends Shape<UseProps> {
  static displayName = 'Use';
  static override defaultProps = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  render() {
    const { props } = this;
    const {
      children,
      x,
      y,
      width,
      height,
      xlinkHref,
      href = xlinkHref,
    } = props;
    const matched = href && href.match(idPattern);
    const match = matched && matched[1];
    if (!match) {
      console.warn(
        'Invalid `href` prop for `Use` element, expected a href like "#id", but got: "' +
          href +
          '"',
      );
    }
    const useProps = {
      href: match ?? undefined,
      x,
      y,
      width,
      height,
    };
    return this.drawn({
      type: 'RNSVGUse',
      props: {
        ref: ref => this.refMethod(ref as (UseElement & NativeMethods) | null),
        ...withoutXY(this, props),
        ...useProps,
      },
      children: children,
    });
  }
}
@Component({
  selector: 'Use',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class Use extends KeptComponent {
  @Input()
  color?: UseProps['color'] = undefined;
  @Input()
  fill?: UseProps['fill'] = undefined;
  @Input()
  fillOpacity?: UseProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: UseProps['fillRule'] = undefined;
  @Input()
  stroke?: UseProps['stroke'] = undefined;
  @Input()
  strokeWidth?: UseProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: UseProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: UseProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: UseProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: UseProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: UseProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: UseProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: UseProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: UseProps['clipRule'] = undefined;
  @Input()
  clipPath?: UseProps['clipPath'] = undefined;
  @Input()
  translate?: UseProps['translate'] = undefined;
  @Input()
  translateX?: UseProps['translateX'] = undefined;
  @Input()
  translateY?: UseProps['translateY'] = undefined;
  @Input()
  origin?: UseProps['origin'] = undefined;
  @Input()
  originX?: UseProps['originX'] = undefined;
  @Input()
  originY?: UseProps['originY'] = undefined;
  @Input()
  scale?: UseProps['scale'] = undefined;
  @Input()
  scaleX?: UseProps['scaleX'] = undefined;
  @Input()
  scaleY?: UseProps['scaleY'] = undefined;
  @Input()
  skew?: UseProps['skew'] = undefined;
  @Input()
  skewX?: UseProps['skewX'] = undefined;
  @Input()
  skewY?: UseProps['skewY'] = undefined;
  @Input()
  rotation?: UseProps['rotation'] = undefined;
  @Input()
  x?: UseProps['x'] = undefined;
  @Input()
  y?: UseProps['y'] = undefined;
  @Input()
  transform?: UseProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: UseProps['onStartShouldSetResponder'] = undefined;
  @Input()
  onStartShouldSetResponderCapture?: UseProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: UseProps['onMoveShouldSetResponder'] = undefined;
  @Input()
  onMoveShouldSetResponderCapture?: UseProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: UseProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: UseProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: UseProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: UseProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: UseProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: UseProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: UseProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: UseProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: UseProps['pointerEvents'] = undefined;
  @Input()
  disabled?: UseProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: UseProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: UseProps['onPress'] = undefined;
  @Input()
  onPressIn?: UseProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: UseProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: UseProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: UseProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: UseProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: UseProps['delayLongPress'] = undefined;
  @Input()
  id?: UseProps['id'] = undefined;
  @Input()
  marker?: UseProps['marker'] = undefined;
  @Input()
  markerStart?: UseProps['markerStart'] = undefined;
  @Input()
  markerMid?: UseProps['markerMid'] = undefined;
  @Input()
  markerEnd?: UseProps['markerEnd'] = undefined;
  @Input()
  mask?: UseProps['mask'] = undefined;
  @Input()
  filter?: UseProps['filter'] = undefined;
  @Input()
  onLayout?: UseProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: UseProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: UseProps['accessible'] = undefined;
  @Input()
  testID?: UseProps['testID'] = undefined;
  @Input()
  xlinkHref?: UseProps['xlinkHref'] = undefined;
  @Input()
  href?: UseProps['href'] = undefined;
  @Input()
  width?: UseProps['width'] = undefined;
  @Input()
  height?: UseProps['height'] = undefined;
  @Input()
  opacity?: UseProps['opacity'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = UseElement;
  override readonly Kept = Use.Kept;
}
export default Use;
