import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import type {
  MeasureInWindowOnSuccessCallback,
  MeasureLayoutOnSuccessCallback,
  MeasureOnSuccessCallback,
  NativeMethods,
} from 'react-native';
import type {
  IColorValue as ColorValue,
  IStyleProp as StyleProp,
  IViewStyle as ViewStyle,
} from '@symbiote-native/angular';
import { findNodeHandle, Platform, StyleSheet } from '@symbiote-native/angular';
import type {
  extractedProps,
  HitSlop,
  NumberProp,
  ResponderInstanceProps,
} from '../../core/lib/extract/types';
import extractResponder from '../lib/extract/extractResponder';
import extractViewBox from '../../core/lib/extract/extractViewBox';
import Shape from './Shape';
import type { GProps } from './G';
import G from './G';
import RNSVGSvgAndroid from '../fabric/AndroidSvgViewNativeComponent';
import RNSVGSvgIOS from '../fabric/IOSSvgViewNativeComponent';
import type { Spec } from '../fabric/NativeSvgViewModule';
import extractOpacity from '../../core/lib/extract/extractOpacity';
import { extractTransformSvgView } from '../../core/lib/extract/extractTransform';
import { type ViewProps } from '../fabric/utils';
const styles = StyleSheet.create({
  svg: {
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
});
const defaultStyle = styles.svg;
export interface SvgProps extends GProps, ViewProps, HitSlop {
  width?: NumberProp;
  height?: NumberProp;
  viewBox?: string;
  preserveAspectRatio?: string;
  color?: ColorValue;
  title?: string;
}
export class SvgElement extends Shape<SvgProps> {
  static displayName = 'Svg';
  static override defaultProps = {
    preserveAspectRatio: 'xMidYMid meet',
  };
  measureInWindow = (callback: MeasureInWindowOnSuccessCallback) => {
    const { root } = this;
    root && root.measureInWindow(callback);
  };
  measure = (callback: MeasureOnSuccessCallback) => {
    const { root } = this;
    root && root.measure(callback);
  };
  measureLayout = (
    relativeToNativeNode: number,
    onSuccess: MeasureLayoutOnSuccessCallback,
    onFail: () => void,
  ) => {
    const { root } = this;
    root && root.measureLayout(relativeToNativeNode, onSuccess, onFail);
  };
  override setNativeProps = (
    props: SvgProps & {
      bbWidth?: NumberProp;
      bbHeight?: NumberProp;
    },
  ) => {
    const { root } = this;
    root && root.setNativeProps(props);
  };
  toDataURL = (callback: (base64: string) => void, options?: object) => {
    if (!callback) {
      return;
    }
    const handle = findNodeHandle(this.root as PortedComponent);
    const RNSVGSvgViewModule: Spec =
      require('../fabric/NativeSvgViewModule').default;
    RNSVGSvgViewModule.toDataURL(handle, options, callback);
  };
  render() {
    const {
      style,
      opacity,
      viewBox,
      children,
      onLayout,
      preserveAspectRatio,
      ...extracted
    } = this.props;
    const stylesAndProps = {
      ...(Array.isArray(style) ? Object.assign({}, ...style) : style),
      ...extracted,
    };
    let {
      width,
      height,
      focusable,
      transform,
      font,
      fill,
      fillOpacity,
      fillRule,
      stroke,
      strokeWidth,
      strokeOpacity,
      strokeDasharray,
      strokeDashoffset,
      strokeLinecap,
      strokeLinejoin,
      strokeMiterlimit,
      position,
    } = stylesAndProps;
    if (
      width === undefined &&
      height === undefined &&
      position !== 'absolute'
    ) {
      width = height = '100%';
    }
    const props: extractedProps = extracted as extractedProps;
    props.focusable = Boolean(focusable) && focusable !== 'false';
    const rootStyles: StyleProp<ViewStyle>[] = [defaultStyle];
    if (style) {
      rootStyles.push(style);
    }
    let override = false;
    const overrideStyles: ViewStyle = {};
    const o = opacity != null ? extractOpacity(opacity) : NaN;
    if (!isNaN(o)) {
      override = true;
      overrideStyles.opacity = o;
    }
    if (width && height) {
      override = true;
      const w = parseInt(width, 10);
      const h = parseInt(height, 10);
      const doNotParseWidth = isNaN(w) || width[width.length - 1] === '%';
      const doNotParseHeight = isNaN(h) || height[height.length - 1] === '%';
      overrideStyles.width = doNotParseWidth ? width : w;
      overrideStyles.height = doNotParseHeight ? height : h;
      overrideStyles.flex = 0;
    }
    if (override) {
      rootStyles.push(overrideStyles);
    }
    props.style = rootStyles.length > 1 ? rootStyles : defaultStyle;
    if (width != null) {
      props.bbWidth = width;
    }
    if (height != null) {
      props.bbHeight = height;
    }
    extractResponder(props, props, this as ResponderInstanceProps);
    const gStyle = Object.assign({}, StyleSheet.flatten(style));
    if (transform) {
      if (gStyle.transform) {
        props.transform = gStyle.transform;
        gStyle.transform = undefined;
      }
      props.transform = extractTransformSvgView(props as any);
    }
    const RNSVGSvg = Platform.OS === 'android' ? RNSVGSvgAndroid : RNSVGSvgIOS;
    return this.drawn({
      type: RNSVGSvg,
      props: {
        ...props,
        ref: ref => this.refMethod(ref as (SvgElement & NativeMethods) | null),
        ...extractViewBox({
          viewBox,
          preserveAspectRatio,
        }),
      },
      children: this.drawn({
        type: G,
        props: {
          ...{
            children,
            style: gStyle,
            font,
            fill,
            fillOpacity,
            fillRule,
            stroke,
            strokeWidth,
            strokeOpacity,
            strokeDasharray,
            strokeDashoffset,
            strokeLinecap,
            strokeLinejoin,
            strokeMiterlimit,
            onLayout,
          },
        },
      }),
    });
  }
}
@Component({
  selector: 'Svg',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class Svg extends KeptComponent {
  @Input()
  color?: SvgProps['color'] = undefined;
  @Input()
  fill?: SvgProps['fill'] = undefined;
  @Input()
  fillOpacity?: SvgProps['fillOpacity'] = undefined;
  @Input()
  fillRule?: SvgProps['fillRule'] = undefined;
  @Input()
  stroke?: SvgProps['stroke'] = undefined;
  @Input()
  strokeWidth?: SvgProps['strokeWidth'] = undefined;
  @Input()
  strokeOpacity?: SvgProps['strokeOpacity'] = undefined;
  @Input()
  strokeDasharray?: SvgProps['strokeDasharray'] = undefined;
  @Input()
  strokeDashoffset?: SvgProps['strokeDashoffset'] = undefined;
  @Input()
  strokeLinecap?: SvgProps['strokeLinecap'] = undefined;
  @Input()
  strokeLinejoin?: SvgProps['strokeLinejoin'] = undefined;
  @Input()
  strokeMiterlimit?: SvgProps['strokeMiterlimit'] = undefined;
  @Input()
  vectorEffect?: SvgProps['vectorEffect'] = undefined;
  @Input()
  clipRule?: SvgProps['clipRule'] = undefined;
  @Input()
  clipPath?: SvgProps['clipPath'] = undefined;
  @Input()
  translate?: SvgProps['translate'] = undefined;
  @Input()
  translateX?: SvgProps['translateX'] = undefined;
  @Input()
  translateY?: SvgProps['translateY'] = undefined;
  @Input()
  origin?: SvgProps['origin'] = undefined;
  @Input()
  originX?: SvgProps['originX'] = undefined;
  @Input()
  originY?: SvgProps['originY'] = undefined;
  @Input()
  scale?: SvgProps['scale'] = undefined;
  @Input()
  scaleX?: SvgProps['scaleX'] = undefined;
  @Input()
  scaleY?: SvgProps['scaleY'] = undefined;
  @Input()
  skew?: SvgProps['skew'] = undefined;
  @Input()
  skewX?: SvgProps['skewX'] = undefined;
  @Input()
  skewY?: SvgProps['skewY'] = undefined;
  @Input()
  rotation?: SvgProps['rotation'] = undefined;
  @Input()
  x?: SvgProps['x'] = undefined;
  @Input()
  y?: SvgProps['y'] = undefined;
  @Input()
  transform?: SvgProps['transform'] = undefined;
  @Input()
  onStartShouldSetResponder?: SvgProps['onStartShouldSetResponder'] = undefined;
  @Input()
  onStartShouldSetResponderCapture?: SvgProps['onStartShouldSetResponderCapture'] =
    undefined;
  @Input()
  onMoveShouldSetResponder?: SvgProps['onMoveShouldSetResponder'] = undefined;
  @Input()
  onMoveShouldSetResponderCapture?: SvgProps['onMoveShouldSetResponderCapture'] =
    undefined;
  @Input()
  onResponderGrant?: SvgProps['onResponderGrant'] = undefined;
  @Input()
  onResponderReject?: SvgProps['onResponderReject'] = undefined;
  @Input()
  onResponderStart?: SvgProps['onResponderStart'] = undefined;
  @Input()
  onResponderMove?: SvgProps['onResponderMove'] = undefined;
  @Input()
  onResponderEnd?: SvgProps['onResponderEnd'] = undefined;
  @Input()
  onResponderRelease?: SvgProps['onResponderRelease'] = undefined;
  @Input()
  onResponderTerminate?: SvgProps['onResponderTerminate'] = undefined;
  @Input()
  onResponderTerminationRequest?: SvgProps['onResponderTerminationRequest'] =
    undefined;
  @Input()
  pointerEvents?: SvgProps['pointerEvents'] = undefined;
  @Input()
  disabled?: SvgProps['disabled'] = undefined;
  @Input()
  touchSoundDisabled?: SvgProps['touchSoundDisabled'] = undefined;
  @Input()
  onPress?: SvgProps['onPress'] = undefined;
  @Input()
  onPressIn?: SvgProps['onPressIn'] = undefined;
  @Input()
  onPressOut?: SvgProps['onPressOut'] = undefined;
  @Input()
  onLongPress?: SvgProps['onLongPress'] = undefined;
  @Input()
  delayPressIn?: SvgProps['delayPressIn'] = undefined;
  @Input()
  delayPressOut?: SvgProps['delayPressOut'] = undefined;
  @Input()
  delayLongPress?: SvgProps['delayLongPress'] = undefined;
  @Input()
  id?: SvgProps['id'] = undefined;
  @Input()
  marker?: SvgProps['marker'] = undefined;
  @Input()
  markerStart?: SvgProps['markerStart'] = undefined;
  @Input()
  markerMid?: SvgProps['markerMid'] = undefined;
  @Input()
  markerEnd?: SvgProps['markerEnd'] = undefined;
  @Input()
  mask?: SvgProps['mask'] = undefined;
  @Input()
  filter?: SvgProps['filter'] = undefined;
  @Input()
  onLayout?: SvgProps['onLayout'] = undefined;
  @Input()
  accessibilityLabel?: SvgProps['accessibilityLabel'] = undefined;
  @Input()
  accessible?: SvgProps['accessible'] = undefined;
  @Input()
  testID?: SvgProps['testID'] = undefined;
  @Input()
  fontStyle?: SvgProps['fontStyle'] = undefined;
  @Input()
  fontVariant?: SvgProps['fontVariant'] = undefined;
  @Input()
  fontWeight?: SvgProps['fontWeight'] = undefined;
  @Input()
  fontStretch?: SvgProps['fontStretch'] = undefined;
  @Input()
  fontSize?: SvgProps['fontSize'] = undefined;
  @Input()
  fontFamily?: SvgProps['fontFamily'] = undefined;
  @Input()
  textAnchor?: SvgProps['textAnchor'] = undefined;
  @Input()
  textDecoration?: SvgProps['textDecoration'] = undefined;
  @Input()
  letterSpacing?: SvgProps['letterSpacing'] = undefined;
  @Input()
  wordSpacing?: SvgProps['wordSpacing'] = undefined;
  @Input()
  kerning?: SvgProps['kerning'] = undefined;
  @Input()
  fontFeatureSettings?: SvgProps['fontFeatureSettings'] = undefined;
  @Input()
  fontVariantLigatures?: SvgProps['fontVariantLigatures'] = undefined;
  @Input()
  fontVariationSettings?: SvgProps['fontVariationSettings'] = undefined;
  @Input()
  font?: SvgProps['font'] = undefined;
  @Input()
  opacity?: SvgProps['opacity'] = undefined;
  @Input()
  hitSlop?: SvgProps['hitSlop'] = undefined;
  @Input()
  width?: SvgProps['width'] = undefined;
  @Input()
  height?: SvgProps['height'] = undefined;
  @Input()
  viewBox?: SvgProps['viewBox'] = undefined;
  @Input()
  preserveAspectRatio?: SvgProps['preserveAspectRatio'] = undefined;
  @Input()
  title?: SvgProps['title'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = SvgElement;
  override readonly Kept = Svg.Kept;
}
export default Svg;
