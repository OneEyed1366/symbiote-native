import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import type { NativeMethods, ImageLoadEventData } from 'react-native';
import type {
  IImageProps as RNImageProps,
  INativeSyntheticEvent as NativeSyntheticEvent,
} from '@symbiote-native/angular';
import { Image } from '@symbiote-native/angular';
import { alignEnum, meetOrSliceTypes } from '../../core/lib/extract/extractViewBox';
import { withoutXY } from '../lib/extract/extractProps';
import type { CommonPathProps, NumberProp } from '../../core/lib/extract/types';
import Shape from './Shape';
import '../fabric/ImageNativeComponent';
const spacesRegExp = /\s+/;
export interface ImageProps extends CommonPathProps {
  x?: NumberProp;
  y?: NumberProp;
  width?: NumberProp;
  height?: NumberProp;
  xlinkHref?: RNImageProps['source'] | string;
  href?: RNImageProps['source'] | string;
  preserveAspectRatio?: string;
  opacity?: NumberProp;
  onLoad?: (e: NativeSyntheticEvent<ImageLoadEventData>) => void;
}
export class SvgImageElement extends Shape<ImageProps> {
  static displayName = 'Image';
  static override defaultProps = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    preserveAspectRatio: 'xMidYMid meet',
  };
  render() {
    const { props } = this;
    const {
      preserveAspectRatio,
      x,
      y,
      width,
      height,
      xlinkHref,
      href = xlinkHref,
      onLoad,
    } = props;
    const modes = preserveAspectRatio
      ? preserveAspectRatio.trim().split(spacesRegExp)
      : [];
    const align = modes[0];
    const meetOrSlice: 'meet' | 'slice' | 'none' | string | undefined =
      modes[1];
    const imageProps = {
      x,
      y,
      width,
      height,
      onLoad,
      meetOrSlice: meetOrSliceTypes[meetOrSlice] || 0,
      align: alignEnum[align] || 'xMidYMid',
      src: !href
        ? null
        : Image.resolveAssetSource(
            typeof href === 'string'
              ? {
                  uri: href,
                }
              : href,
          ),
    };
    return this.drawn({
      type: 'RNSVGImage',
      props: {
        ref: ref =>
          this.refMethod(ref as (SvgImageElement & NativeMethods) | null),
        ...withoutXY(this, props),
        ...imageProps,
      },
    });
  }
}
@Component({
  selector: 'SvgImage',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class SvgImage extends KeptComponent {
  @Input()
  color?: ImageProps['color'] = undefined;
  @Input()
  fill?: ImageProps['fill'] = undefined;
  @Input()
  fillOpacity?: ImageProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: ImageProps['fillRule'] = undefined;
  @Input()
  stroke?: ImageProps['stroke'] = undefined;
  @Input()
  strokeWidth?: ImageProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: ImageProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: ImageProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: ImageProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: ImageProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: ImageProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: ImageProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: ImageProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: ImageProps['clipRule'] = undefined;
  @Input()
  clipPath?: ImageProps['clipPath'] = undefined;
  @Input()
  translate?: ImageProps['translate'] = undefined;
  @Input()
  translateX?: ImageProps['translateX'] = undefined;
  @Input()
  translateY?: ImageProps['translateY'] = undefined;
  @Input()
  origin?: ImageProps['origin'] = undefined;
  @Input()
  originX?: ImageProps['originX'] = undefined;
  @Input()
  originY?: ImageProps['originY'] = undefined;
  @Input()
  scale?: ImageProps['scale'] = undefined;
  @Input()
  scaleX?: ImageProps['scaleX'] = undefined;
  @Input()
  scaleY?: ImageProps['scaleY'] = undefined;
  @Input()
  skew?: ImageProps['skew'] = undefined;
  @Input()
  skewX?: ImageProps['skewX'] = undefined;
  @Input()
  skewY?: ImageProps['skewY'] = undefined;
  @Input()
  rotation?: ImageProps['rotation'] = undefined;
  @Input()
  x?: ImageProps['x'] = undefined;
  @Input()
  y?: ImageProps['y'] = undefined;
  @Input()
  transform?: ImageProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: ImageProps['onStartShouldSetResponder'] =
    undefined;
  @Input()
  onStartShouldSetResponderCapture?: ImageProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: ImageProps['onMoveShouldSetResponder'] = undefined;
  @Input()
  onMoveShouldSetResponderCapture?: ImageProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: ImageProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: ImageProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: ImageProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: ImageProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: ImageProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: ImageProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: ImageProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: ImageProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: ImageProps['pointerEvents'] = undefined;
  @Input()
  disabled?: ImageProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: ImageProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: ImageProps['onPress'] = undefined;
  @Input()
  onPressIn?: ImageProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: ImageProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: ImageProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: ImageProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: ImageProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: ImageProps['delayLongPress'] = undefined;
  @Input()
  id?: ImageProps['id'] = undefined;
  @Input()
  marker?: ImageProps['marker'] = undefined;
  @Input()
  markerStart?: ImageProps['markerStart'] = undefined;
  @Input()
  markerMid?: ImageProps['markerMid'] = undefined;
  @Input()
  markerEnd?: ImageProps['markerEnd'] = undefined;
  @Input()
  mask?: ImageProps['mask'] = undefined;
  @Input()
  filter?: ImageProps['filter'] = undefined;
  @Input()
  onLayout?: ImageProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: ImageProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: ImageProps['accessible'] = undefined;
  @Input()
  testID?: ImageProps['testID'] = undefined;
  @Input()
  width?: ImageProps['width'] = undefined;
  @Input()
  height?: ImageProps['height'] = undefined;
  @Input()
  xlinkHref?: ImageProps['xlinkHref'] = undefined;
  @Input()
  href?: ImageProps['href'] = undefined;
  @Input()
  preserveAspectRatio?: ImageProps['preserveAspectRatio'] = undefined;
  @Input()
  opacity?: ImageProps['opacity'] = undefined;
  @Input()
  onLoad?: ImageProps['onLoad'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = SvgImageElement;
  override readonly Kept = SvgImage.Kept;
}
export default SvgImage;
