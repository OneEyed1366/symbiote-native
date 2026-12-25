import type { Component } from 'svelte';
import { animatedModule } from '../core/animated-tag';
import { createAnimatedComponent as identity } from '../core/animated-component';
import type { IAnimatedHostBase } from '../core/animated-host-props';
import AnimatedFlatList from './animated-flat-list.svelte';
import AnimatedScrollView from './animated-scroll-view.svelte';
import type { IAnimatedHostProps, IAnimatedTags } from './animated-host-props';

export type { IAnimatedHostProps };
type IAnimatedProps = Pick<
  IAnimatedHostBase<{ style?: unknown }>,
  'animatedProps'
>;

export const createAnimatedComponent: {
  <
    Props extends Record<string, unknown>,
    Exports extends Record<string, unknown>,
  >(
    component: Component<Props, Exports>,
  ): Component<Props & IAnimatedProps, Exports>;
  <Value>(component: Value): Value;
} = identity;
export const createCSSAnimatedComponent = createAnimatedComponent;

const animated = animatedModule<
  IAnimatedTags,
  typeof AnimatedScrollView,
  typeof AnimatedFlatList
>(AnimatedScrollView, AnimatedFlatList);

export const { View, Text, Image, TextInput, ScrollView, FlatList } = animated;

export default { ...animated.Animated, createAnimatedComponent };
