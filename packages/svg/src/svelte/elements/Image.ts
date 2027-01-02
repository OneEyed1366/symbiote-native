import { keptElement } from '@symbiote-native/svelte/port-runtime';
import type { NativeMethods, ImageLoadEventData } from 'react-native';
import type {
  IImageProps as RNImageProps,
  INativeSyntheticEvent as NativeSyntheticEvent,
} from '@symbiote-native/svelte';
import { Image } from '@symbiote-native/svelte';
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
const SvgImage = keptElement(SvgImageElement);
export default SvgImage;
