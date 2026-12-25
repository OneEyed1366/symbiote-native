// Compiled, not run: it fails the build if Animated.View stops taking what upstream's takes, or
// starts taking what it should not. `@ts-expect-error` is itself an error when its line compiles
import {
  Component,
  type ComponentType,
  type ReactElement,
  type Ref,
} from 'react';
import type { IHostInstance } from '@symbiote-native/react';
import Animated from './animated';
import { bouncingBall } from '../core/animated-host-props.type-check';
import {
  FadeIn,
  FadeOut,
  LinearTransition,
  measure,
  scrollTo,
  SharedTransition,
} from '../core';
import type {
  AnimatedScrollViewProps,
  FlatListPropsWithLayout,
  LayoutAnimationsValues,
  PerformanceMonitorProps,
  SharedTransitionBoundaryProps,
} from './index';
import { useAnimatedScrollHandler } from './hooks/use-animated-scroll-handler';
import { useSharedValue } from './hooks/use-shared-value';
import { useAnimatedStyle } from './hooks/use-animated-style';
import { useAnimatedProps } from './hooks/use-animated-props';
import { useAnimatedRef } from './hooks/use-animated-ref';

export function AnimatedViewTakesWhatUpstreamsTakes({
  size,
}: {
  size: number;
}): ReactElement {
  const style = useAnimatedStyle(() => {
    'worklet';
    return { opacity: 1 };
  });
  const animatedProps = useAnimatedProps<{ accessibilityLabel: string }>(() => {
    'worklet';
    return { accessibilityLabel: 'x' };
  });
  const ref = useAnimatedRef();
  const sized = { width: size };
  return (
    <Animated.View
      ref={ref}
      style={[sized, style]}
      animatedProps={[animatedProps, [animatedProps]]}
      entering={FadeIn}
      exiting={FadeOut.duration(100)}
      layout={LinearTransition}
      sharedTransitionTag="box"
      sharedTransitionStyle={new SharedTransition()}
    />
  );
}

declare const NativeView: ComponentType<{
  label: string;
  ref?: Ref<IHostInstance>;
}>;
const AnimatedNativeView = Animated.createAnimatedComponent(NativeView);

export function AnimatedComponentRetainsItsPropsAndRef(): ReactElement {
  const animatedProps = useAnimatedProps(() => ({ opacity: 1 }));
  const ref = useAnimatedRef();
  return (
    <AnimatedNativeView label="hello" ref={ref} animatedProps={animatedProps} />
  );
}

export function AnimatedComponentStillRequiresItsOwnProps(): ReactElement {
  // @ts-expect-error label is required by the wrapped component
  return <AnimatedNativeView />;
}

export function AnimatedComponentRejectsWrongRef(): ReactElement {
  // @ts-expect-error the wrapped component accepts host refs, not strings
  return <AnimatedNativeView label="hello" ref="wrong" />;
}

const FunctionWithStatic = Object.assign((_props: { label: string }) => null, {
  version: 1,
});
const AnimatedFunction = Animated.createAnimatedComponent(FunctionWithStatic);
export function AnimatedFunctionRetainsStatics(): ReactElement {
  const version: number = AnimatedFunction.version;
  const animatedProps = useAnimatedProps(() => ({ opacity: 1 }));
  return (
    <AnimatedFunction label={String(version)} animatedProps={animatedProps} />
  );
}

class NativeClass extends Component<{ label: string }> {
  static version = 1;
  override render(): null {
    return null;
  }
}
const AnimatedClass = Animated.createAnimatedComponent(NativeClass);

export function AnimatedComponentRetainsClassRef(): ReactElement {
  const ref: Ref<NativeClass> = () => undefined;
  const version: number = AnimatedClass.version;
  const animatedProps = useAnimatedProps(() => ({ opacity: 1 }));
  return (
    <AnimatedClass
      label={String(version)}
      ref={ref}
      animatedProps={animatedProps}
    />
  );
}

export function AnimatedRefReachesThePlatformFunctions(): void {
  const ref = useAnimatedRef();
  scrollTo(ref, 0, 0, true);
  measure(ref);
}

export function AnimatedScrollViewTakesAScrollHandler(): ReactElement {
  const onScroll = useAnimatedScrollHandler(() => {
    'worklet';
  });
  const offset = useSharedValue(0);
  const ref = useAnimatedRef();
  return (
    <Animated.ScrollView
      ref={ref}
      onScroll={onScroll}
      scrollViewOffset={offset}
    />
  );
}

const noop = (): void => undefined;

export function AnimatedViewTakesCssCallbacksAndAnimationStyle(): ReactElement {
  return (
    <Animated.View
      style={bouncingBall.ball}
      onCSSAnimationEnd={noop}
      onCSSTransitionStart={noop}
    />
  );
}

export function AnimatedViewRefusesAnUnknownProp(): ReactElement {
  return (
    // @ts-expect-error `View` is typed by IViewProps plus the animated ones
    <Animated.View definitelyNotAViewProp={1} />
  );
}

export function AnimatedViewRefusesAWrongEnteringAnimation(): ReactElement {
  return (
    // @ts-expect-error an entering animation is a builder or a function, not a number
    <Animated.View entering={5} />
  );
}

// The type names upstream's entry carries under its own spelling, next to ours
export type IUpstreamTypeNames = [
  LayoutAnimationsValues,
  FlatListPropsWithLayout<number>,
  PerformanceMonitorProps,
  AnimatedScrollViewProps,
  SharedTransitionBoundaryProps,
];
