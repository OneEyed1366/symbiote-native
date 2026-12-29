// The value graph and drivers spread in verbatim from `@symbiote-native/engine`
// `Animated.View` and `createAnimatedComponent` exist for code that holds a component reference
// (a primitive tag is still `<view style={{ opacity: v }}>`, resolved by engine host-binding)

import type { Component, ComponentProps } from 'svelte';
import {
  type AnimatedNode,
  AnimatedDrivers,
  AnimatedMock,
  Platform,
} from '@symbiote-native/engine';
import FlatList from '../../components/flat-list/index.svelte';
import SectionList from '../../components/section-list/index.svelte';
import AnimatedView from './animated-view.svelte';

export type IWithAnimatedProps<P> = {
  [K in keyof P]: K extends 'key' | 'ref' ? P[K] : P[K] | AnimatedNode;
};

// Host nodes resolve animated leaves through engine host-binding, so the wrap is identity
export const createAnimatedComponent = <C extends Component>(
  component: C,
): Component<IWithAnimatedProps<ComponentProps<C>>> => component;

// `isDisableAnimations` swaps the driver half for `AnimatedMock`, keeping components live
const drivers = Platform.isDisableAnimations ? AnimatedMock : AnimatedDrivers;

// `typeof import()` names each module rather than svelte2tsx's private `$$IsomorphicComponent` type
type IAnimatedNamespace = {
  View: typeof import('./animated-view.svelte').default;
  FlatList: typeof import('../../components/flat-list/index.svelte').default;
  SectionList: typeof import('../../components/section-list/index.svelte').default;
  createAnimatedComponent: typeof createAnimatedComponent;
};

export const Animated: IAnimatedNamespace & typeof drivers = {
  View: AnimatedView,
  FlatList,
  SectionList,
  createAnimatedComponent,
  ...drivers,
};
