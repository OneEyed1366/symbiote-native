import { PortedElement } from '@symbiote-native/angular/port-runtime';
import { runEffect } from '@symbiote-native/angular/port-runtime';
import {
  Component,
  ElementRef,
  Input,
  NO_ERRORS_SCHEMA,
  ViewChild,
  computed,
} from '@angular/core';
import type { Signal } from '@angular/core';
import {
  SYMBIOTE_ELEMENTS,
  SymbioteHostPropsDirective,
  hostInstance,
} from '@symbiote-native/angular';
import { processColor } from '@symbiote-native/angular';
import type {
  INativeSyntheticEvent as NativeSyntheticEvent,
  IStyleProp as StyleProp,
  IViewStyle as ViewStyle,
} from '@symbiote-native/angular';
import { parsePossibleSources } from '../../core/utils';
import type { LottieViewProps } from '../../core/types';
import { Commands } from '../../core/specs/LottieAnimationViewNativeComponent';
type Props = LottieViewProps & {
  containerStyle?: StyleProp<ViewStyle>;
};
function setupLottieView(_inputs: Signal<Partial<Props>>) {
  const _bound = computed(() => {
    const {
      source,
      progress = 0,
      speed: _speed = 1,
      loop = true,
      autoPlay = false,
      enableMergePathsAndroidForKitKatAndAbove = false,
      applyOpacityToLayersAndroid = false,
      enableSafeModeAndroid = false,
      cacheComposition = true,
      useNativeLooping = false,
      resizeMode = 'contain',
      colorFilters: _colorFilters = [],
      textFiltersAndroid = [],
      textFiltersIOS = [],
      style,
      duration,
      containerStyle,
      onAnimationFinish,
      onAnimationFailure,
      onAnimationLoaded,
      hover,
      ...props
    } = _inputs();
    return {
      source,
      progress,
      _speed,
      loop,
      autoPlay,
      enableMergePathsAndroidForKitKatAndAbove,
      applyOpacityToLayersAndroid,
      enableSafeModeAndroid,
      cacheComposition,
      useNativeLooping,
      resizeMode,
      _colorFilters,
      textFiltersAndroid,
      textFiltersIOS,
      style,
      duration,
      containerStyle,
      onAnimationFinish,
      onAnimationFailure,
      onAnimationLoaded,
      hover,
      props,
    };
  });
  const source = computed(() => _bound().source);
  const progress = computed(() => _bound().progress);
  const _speed = computed(() => _bound()._speed);
  const loop = computed(() => _bound().loop);
  const autoPlay = computed(() => _bound().autoPlay);
  const enableMergePathsAndroidForKitKatAndAbove = computed(
    () => _bound().enableMergePathsAndroidForKitKatAndAbove,
  );
  const applyOpacityToLayersAndroid = computed(
    () => _bound().applyOpacityToLayersAndroid,
  );
  const enableSafeModeAndroid = computed(() => _bound().enableSafeModeAndroid);
  const cacheComposition = computed(() => _bound().cacheComposition);
  const useNativeLooping = computed(() => _bound().useNativeLooping);
  const resizeMode = computed(() => _bound().resizeMode);
  const _colorFilters = computed(() => _bound()._colorFilters);
  const textFiltersAndroid = computed(() => _bound().textFiltersAndroid);
  const textFiltersIOS = computed(() => _bound().textFiltersIOS);
  const style = computed(() => _bound().style);
  const duration = computed(() => _bound().duration);
  const containerStyle = computed(() => _bound().containerStyle);
  const onAnimationFinish = computed(() => _bound().onAnimationFinish);
  const onAnimationFailure = computed(() => _bound().onAnimationFailure);
  const onAnimationLoaded = computed(() => _bound().onAnimationLoaded);
  const hover = computed(() => _bound().hover);
  const props = computed(() => _bound().props);
  const lottieAnimationViewRef: {
    current: import('@symbiote-native/angular').IHostInstance | undefined;
  } = {
    current: undefined,
  };
  function play(startFrame?: number, endFrame?: number): void {
    Commands.play(
      lottieAnimationViewRef.current,
      startFrame ?? -1,
      endFrame ?? -1,
    );
  }
  function reset() {
    Commands.reset(lottieAnimationViewRef.current);
  }
  function pause() {
    Commands.pause(lottieAnimationViewRef.current);
  }
  function resume() {
    Commands.resume(lottieAnimationViewRef.current);
  }
  const _onAnimationFinish = (
    evt: NativeSyntheticEvent<{
      isCancelled: boolean;
    }>,
  ) => {
    onAnimationFinish()?.(evt.nativeEvent.isCancelled);
  };
  const _onAnimationFailure = (
    evt: NativeSyntheticEvent<{
      error: string;
    }>,
  ) => {
    onAnimationFailure()?.(evt.nativeEvent.error);
  };
  const _onAnimationLoaded = () => {
    onAnimationLoaded()?.();
  };
  function captureRef(ref: import('@symbiote-native/angular').IHostInstance) {
    if (ref === null) {
      return;
    }
    lottieAnimationViewRef.current = ref;
    if (autoPlay() === true) {
      play();
    }
  }
  const handle: ILottieViewHandle = {
    play,
    reset,
    pause,
    resume,
  };
  runEffect(() => {
    if (hover() != undefined && __DEV__) {
      console.warn('lottie-react-native: hover is only supported on web');
    }
  }, []);
  runEffect(() => {
    const _source = source();
    if (_source == null) {
      console.warn(
        'LottieView needs `source` parameter, provided value for source:',
        _source,
      );
    }
  }, [() => source()]);
  const sources = computed(() => {
    const _source2 = source();
    if (_source2 == null) throw new Error('read behind its guard');
    return parsePossibleSources(_source2);
  });
  const speed = computed(() => {
    const _duration = duration();
    const _source3 = source();
    if (_source3 == null) throw new Error('read behind its guard');
    return _duration &&
      (
        sources() ??
        (() => {
          throw new TypeError('Cannot read properties of sources');
        })()
      ).sourceJson &&
      (_source3 as any).fr
      ? Math.round(
          (((_source3 as any).op / (_source3 as any).fr) * 1000) / _duration,
        )
      : _speed();
  });
  const colorFilters = computed(() => {
    if (source() == null) throw new Error('read behind its guard');
    return _colorFilters()?.map(colorFilter => ({
      ...colorFilter,
      color: processColor(colorFilter.color),
    }));
  });
  return {
    drawn0Props: computed(() => ({
      style: containerStyle(),
      collapsable: false,
    })),
    drawn0Shown: computed(() => !(source() == null) && containerStyle()),
    drawn1Props: computed(() => ({
      ...props(),
      progress: progress(),
      loop: loop(),
      enableMergePathsAndroidForKitKatAndAbove:
        enableMergePathsAndroidForKitKatAndAbove(),
      applyOpacityToLayersAndroid: applyOpacityToLayersAndroid(),
      enableSafeModeAndroid: enableSafeModeAndroid(),
      cacheComposition: cacheComposition(),
      useNativeLooping: useNativeLooping(),
      hover: hover(),
      colorFilters: colorFilters(),
      textFiltersAndroid: textFiltersAndroid(),
      textFiltersIOS: textFiltersIOS(),
      speed: speed(),
      style: style(),
      onAnimationFinish: _onAnimationFinish,
      onAnimationFailure: _onAnimationFailure,
      onAnimationLoaded: _onAnimationLoaded,
      autoPlay: autoPlay(),
      resizeMode: resizeMode(),
      ...sources(),
    })),
    drawn1Ref: computed(() => captureRef),
    drawn2Props: computed(() => ({
      ...props(),
      progress: progress(),
      loop: loop(),
      enableMergePathsAndroidForKitKatAndAbove:
        enableMergePathsAndroidForKitKatAndAbove(),
      applyOpacityToLayersAndroid: applyOpacityToLayersAndroid(),
      enableSafeModeAndroid: enableSafeModeAndroid(),
      cacheComposition: cacheComposition(),
      useNativeLooping: useNativeLooping(),
      hover: hover(),
      colorFilters: colorFilters(),
      textFiltersAndroid: textFiltersAndroid(),
      textFiltersIOS: textFiltersIOS(),
      speed: speed(),
      style: style(),
      onAnimationFinish: _onAnimationFinish,
      onAnimationFailure: _onAnimationFailure,
      onAnimationLoaded: _onAnimationLoaded,
      autoPlay: autoPlay(),
      resizeMode: resizeMode(),
      ...sources(),
    })),
    drawn2Shown: computed(() => !(source() == null) && !containerStyle()),
    drawn2Ref: computed(() => captureRef),
    handle: handle,
  };
}
export
@Component({
  selector: 'LottieView',
  standalone: true,
  imports: [SymbioteHostPropsDirective, SYMBIOTE_ELEMENTS],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (scope.drawn0Shown()) { <view [symbioteHostProps]="scope.drawn0Props()"><LottieAnimationView #drawn1 [symbioteHostProps]="scope.drawn1Props()"><ng-content /></LottieAnimationView></view> }@if (scope.drawn2Shown()) { <LottieAnimationView #drawn2 [symbioteHostProps]="scope.drawn2Props()"><ng-content /></LottieAnimationView> }',
})
class LottieView extends PortedElement<
  Props,
  ReturnType<typeof setupLottieView>
> {
  @Input({
    required: true,
  })
  source?: Props['source'] = undefined;
  @Input()
  progress?: Props['progress'] = undefined;
  @Input()
  speed?: Props['speed'] = undefined;
  @Input()
  duration?: Props['duration'] = undefined;
  @Input()
  loop?: Props['loop'] = undefined;
  @Input()
  webStyle?: Props['webStyle'] = undefined;
  @Input()
  resizeMode?: Props['resizeMode'] = undefined;
  @Input()
  renderMode?: Props['renderMode'] = undefined;
  @Input()
  autoPlay?: Props['autoPlay'] = undefined;
  @Input()
  onAnimationFinish?: Props['onAnimationFinish'] = undefined;
  @Input()
  onAnimationFailure?: Props['onAnimationFailure'] = undefined;
  @Input()
  onAnimationLoaded?: Props['onAnimationLoaded'] = undefined;
  @Input()
  onAnimationLoop?: Props['onAnimationLoop'] = undefined;
  @Input()
  colorFilters?: Props['colorFilters'] = undefined;
  @Input()
  enableMergePathsAndroidForKitKatAndAbove?: Props['enableMergePathsAndroidForKitKatAndAbove'] =
    undefined;
  @Input()
  applyOpacityToLayersAndroid?: Props['applyOpacityToLayersAndroid'] =
    undefined;
  @Input()
  enableSafeModeAndroid?: Props['enableSafeModeAndroid'] = undefined;
  @Input()
  cacheComposition?: Props['cacheComposition'] = undefined;
  @Input()
  textFiltersAndroid?: Props['textFiltersAndroid'] = undefined;
  @Input()
  imageAssetsFolder?: Props['imageAssetsFolder'] = undefined;
  @Input()
  hardwareAccelerationAndroid?: Props['hardwareAccelerationAndroid'] =
    undefined;
  @Input()
  textFiltersIOS?: Props['textFiltersIOS'] = undefined;
  @Input()
  useNativeLooping?: Props['useNativeLooping'] = undefined;
  @Input()
  hover?: Props['hover'] = undefined;
  @Input()
  direction?: Props['direction'] = undefined;
  @Input()
  containerStyle?: Props['containerStyle'] = undefined;
  private readonly drawn1Attach = this.hostRef(node =>
    this.handOver(this.scope.drawn1Ref(), node),
  );
  @ViewChild('drawn1', {
    read: ElementRef,
  })
  set drawn1(ref: ElementRef<unknown> | undefined) {
    this.drawn1Attach(hostInstance(ref?.nativeElement) ?? null);
  }
  private readonly drawn2Attach = this.hostRef(node =>
    this.handOver(this.scope.drawn2Ref(), node),
  );
  @ViewChild('drawn2', {
    read: ElementRef,
  })
  set drawn2(ref: ElementRef<unknown> | undefined) {
    this.drawn2Attach(hostInstance(ref?.nativeElement) ?? null);
  }
  play(
    ...args: Parameters<ReturnType<typeof setupLottieView>['handle']['play']>
  ): ReturnType<ReturnType<typeof setupLottieView>['handle']['play']> {
    return this.scope.handle.play(...args);
  }
  reset(
    ...args: Parameters<ReturnType<typeof setupLottieView>['handle']['reset']>
  ): ReturnType<ReturnType<typeof setupLottieView>['handle']['reset']> {
    return this.scope.handle.reset(...args);
  }
  pause(
    ...args: Parameters<ReturnType<typeof setupLottieView>['handle']['pause']>
  ): ReturnType<ReturnType<typeof setupLottieView>['handle']['pause']> {
    return this.scope.handle.pause(...args);
  }
  resume(
    ...args: Parameters<ReturnType<typeof setupLottieView>['handle']['resume']>
  ): ReturnType<ReturnType<typeof setupLottieView>['handle']['resume']> {
    return this.scope.handle.resume(...args);
  }
  protected readonly setup = setupLottieView;
}
export type ILottieViewHandle = {
  play: (startFrame?: number, endFrame?: number) => void;
  reset: () => void;
  pause: () => void;
  resume: () => void;
};
