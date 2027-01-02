import type { ComponentType, ReactNode } from 'react';
import { animatedModule } from '../core/animated-tag';
import type { IAnimatedHostBase } from '../core/animated-host-props';
import { AnimatedFlatList } from './animated-flat-list';
import { AnimatedScrollView } from './animated-scroll-view';
import type { IAnimatedHostProps, IAnimatedTags } from './animated-host-props';

export type { IAnimatedHostProps };
import { createAnimatedComponent as identity } from '../core/animated-component';
export { createCSSAnimatedComponent } from '../core/animated-component';

type IAnimatedProps = Pick<
  IAnimatedHostBase<{ style?: unknown }>,
  'animatedProps'
>;
type IAnimatedFunction<FunctionType> = FunctionType extends (
  props: infer Props,
) => infer Result
  ? FunctionType & ((props: Props & IAnimatedProps) => Result)
  : never;
type IAnimatedClass<Class> = Class extends new (
  props: infer Props,
) => infer Instance
  ? Class &
      (new (
        props: Props & IAnimatedProps,
      ) => Instance & { readonly props: Props & IAnimatedProps })
  : never;

export function createAnimatedComponent<
  Class extends new (props: never) => object,
>(component: Class): IAnimatedClass<Class>;
export function createAnimatedComponent<
  FunctionType extends (props: never) => ReactNode,
>(component: FunctionType): IAnimatedFunction<FunctionType>;
export function createAnimatedComponent<Props extends object>(
  component: ComponentType<Props>,
): ComponentType<Props & IAnimatedProps>;
export function createAnimatedComponent<Component>(
  component: Component,
): Component;
export function createAnimatedComponent(component: unknown): unknown {
  // Custom components must pass animated props to a host node for the engine to bind them
  return identity(component);
}

const animated = animatedModule<
  IAnimatedTags,
  typeof AnimatedScrollView,
  typeof AnimatedFlatList
>(AnimatedScrollView, AnimatedFlatList);

export const { View, Text, Image, TextInput, ScrollView, FlatList } = animated;

export default { ...animated.Animated, createAnimatedComponent };
