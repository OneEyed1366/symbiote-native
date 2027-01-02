// Compiled, not run: it fails the build if `Animated.View` stops taking an animated ref
// or starts taking a prop its view lacks, as `@ts-expect-error` errors when its line compiles
import type { IViewProps } from '@symbiote-native/svelte';
import type { Component, ComponentProps } from 'svelte';
import Animated, {
  createAnimatedComponent,
  type IAnimatedHostProps,
} from './animated';
import { hooks } from './runes/hooks';

type IView = IAnimatedHostProps<IViewProps>;

declare const customView: Component<{ required: string }>;
declare const animatedProps: ReturnType<typeof hooks.useAnimatedProps>;
const _animatedCustomView = createAnimatedComponent(customView);
const _defaultAnimatedCustomView = Animated.createAnimatedComponent(customView);
void ({ required: 'value', animatedProps } satisfies ComponentProps<
  typeof _animatedCustomView
>);
void ({ required: 'value', animatedProps } satisfies ComponentProps<
  typeof _defaultAnimatedCustomView
>);

export function viewTakesAnAnimatedRef(): IView {
  return { ref: hooks.useAnimatedRef() };
}

export const viewRefusesAnUnknownProp: IView = {
  // @ts-expect-error `View` is typed by IViewProps plus the animated ones
  definitelyNotAViewProp: 1,
};
