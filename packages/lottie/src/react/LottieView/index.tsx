import { createElement } from "react";
import React from 'react';
import { processColor } from "@symbiote-native/react";
import type { INativeSyntheticEvent as NativeSyntheticEvent, IStyleProp as StyleProp, IViewStyle as ViewStyle } from "@symbiote-native/react";
import { parsePossibleSources } from '../../core/utils';
import type { LottieViewProps } from '../../core/types';
import { Commands } from '../../core/specs/LottieAnimationViewNativeComponent';
const NativeLottieAnimationView = "LottieAnimationView";
type ILottieProps = LottieViewProps & {
  containerStyle?: StyleProp<ViewStyle>;
};
const defaultProps = {
  progress: 0,
  speed: 1,
  loop: true,
  autoPlay: false,
  enableMergePathsAndroidForKitKatAndAbove: false,
  applyOpacityToLayersAndroid: false,
  enableSafeModeAndroid: false,
  cacheComposition: true,
  useNativeLooping: false,
  resizeMode: 'contain',
  colorFilters: [],
  textFiltersAndroid: [],
  textFiltersIOS: []
} satisfies Partial<ILottieProps>;
export class LottieView extends React.PureComponent<ILottieProps, Record<string, never>> {
  static defaultProps = defaultProps;
  private lottieAnimationViewRef: import("@symbiote-native/react").IHostInstance | undefined;
  constructor(props: ILottieProps) {
    super(props);
    this.play = this.play.bind(this);
    this.reset = this.reset.bind(this);
    this.pause = this.pause.bind(this);
    this.resume = this.resume.bind(this);
    this.onAnimationFinish = this.onAnimationFinish.bind(this);
    this.captureRef = this.captureRef.bind(this);
    if (props.hover !== undefined && __DEV__) {
      console.warn('lottie-react-native: hover is only supported on web');
    }
  }
  play(startFrame?: number, endFrame?: number): void {
    Commands.play(this.lottieAnimationViewRef, startFrame ?? -1, endFrame ?? -1);
  }
  reset() {
    Commands.reset(this.lottieAnimationViewRef);
  }
  pause() {
    Commands.pause(this.lottieAnimationViewRef);
  }
  resume() {
    Commands.resume(this.lottieAnimationViewRef);
  }
  private onAnimationFinish = (evt: NativeSyntheticEvent<{
    isCancelled: boolean;
  }>) => {
    this.props.onAnimationFinish?.(evt.nativeEvent.isCancelled);
  };
  private onAnimationFailure = (evt: NativeSyntheticEvent<{
    error: string;
  }>) => {
    this.props.onAnimationFailure?.(evt.nativeEvent.error);
  };
  private onAnimationLoaded = () => {
    this.props.onAnimationLoaded?.();
  };
  private captureRef(ref: import("@symbiote-native/react").IHostInstance) {
    if (ref === null) {
      return;
    }
    this.lottieAnimationViewRef = ref;
    if (this.props.autoPlay === true) {
      this.play();
    }
  }
  private renderLottieView() {
    const {
      style,
      source,
      autoPlay,
      duration,
      textFiltersAndroid,
      textFiltersIOS,
      resizeMode,
      containerStyle: _containerStyle,
      ...rest
    } = this.props;
    const sources = parsePossibleSources(source);
    const frameSource = typeof source === 'object' && source !== null && 'fr' in source && 'op' in source ? source : null;
    const speed = duration && sources?.sourceJson && frameSource ? Math.round(frameSource.op / frameSource.fr * 1_000 / duration) : this.props.speed;
    const colorFilters = this.props.colorFilters?.map(colorFilter => ({
      ...colorFilter,
      color: processColor(colorFilter.color)
    }));
    return createElement(NativeLottieAnimationView, {
      ref: this.captureRef,
      ...rest,
      colorFilters: colorFilters,
      textFiltersAndroid: textFiltersAndroid,
      textFiltersIOS: textFiltersIOS,
      speed: speed,
      style: style,
      onAnimationFinish: this.onAnimationFinish,
      onAnimationFailure: this.onAnimationFailure,
      onAnimationLoaded: this.onAnimationLoaded,
      autoPlay: autoPlay,
      resizeMode: resizeMode,
      ...sources
    });
  }
  override render(): React.ReactNode {
    const {
      source,
      containerStyle
    } = this.props;
    if (source == null) {
      console.warn('LottieView needs `source` parameter, provided value for source:', source);
      return null;
    }
    if (containerStyle) {
      return createElement('view', { style: containerStyle, collapsable: false }, this.renderLottieView());
    }
    return this.renderLottieView();
  }
}
