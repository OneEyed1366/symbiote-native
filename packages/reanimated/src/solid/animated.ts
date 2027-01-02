import { animatedModule } from '../core/animated-tag';
import { AnimatedFlatList } from './animated-flat-list';
import { AnimatedScrollView } from './animated-scroll-view';
import type { IAnimatedHostProps, IAnimatedTags } from './animated-host-props';
import { createAnimatedComponent as identity } from '../core/animated-component';
import type { IAnimatedHostBase } from '../core/animated-host-props';

export type { IAnimatedHostProps };
type IAnimatedProps = Pick<
  IAnimatedHostBase<{ style?: unknown }>,
  'animatedProps'
>;

export const createAnimatedComponent: {
  <Props extends object, Result>(
    component: (props: Props) => Result,
  ): (props: Props & IAnimatedProps) => Result;
  <Component>(component: Component): Component;
} = identity;
export const createCSSAnimatedComponent = createAnimatedComponent;

const animated = animatedModule<
  IAnimatedTags,
  typeof AnimatedScrollView,
  typeof AnimatedFlatList
>(AnimatedScrollView, AnimatedFlatList);

export const { View, Text, Image, TextInput, ScrollView, FlatList } = animated;

export default { ...animated.Animated, createAnimatedComponent };
