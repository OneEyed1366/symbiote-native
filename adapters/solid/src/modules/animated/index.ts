// Solid's Animated namespace over the engine's value graph and drivers
// Host nodes accept animated props directly; only the list components need wrappers
// Native-driver promotion belongs to the animation graph, not this module

import type { Component, ComponentProps } from 'solid-js';
import {
  AnimatedDrivers,
  AnimatedMock,
  Platform,
} from '@symbiote-native/engine';
import { FlatList } from '../../components/flat-list';
import { SectionList } from '../../components/section-list';
import { createAnimatedComponent } from './create-animated-component';

export { createAnimatedComponent } from './create-animated-component';
export type {
  IAnimatedComponentProps,
  IWithAnimatedProps,
} from './create-animated-component';
// The pure graph leaves live in the engine (they extend AnimatedWithChildren, no framework);
// re-exported so this adapter's Animated surface matches React's.
export {
  AnimatedProps,
  AnimatedStyle,
  AnimatedTransform,
} from '@symbiote-native/engine';

// The list family goes behind memoized LAZY getters, mirroring RN's own
// `get FlatList() { return require(…) }`.
type IAnimatedFlatList = Component<ComponentProps<typeof FlatList>>;
type IAnimatedSectionList = Component<ComponentProps<typeof SectionList>>;

let animatedFlatList: IAnimatedFlatList | undefined;
let animatedSectionList: IAnimatedSectionList | undefined;

// RN swaps the WHOLE driver namespace for the mock when the host reports isDisableAnimations
// (reduced motion / test env): same surface, every animation jumping to its final value with no
// frames. The COMPONENTS stay live in both branches — only this half is swapped, exactly as RN
// spreads `...Animated` over the same component getters.
const drivers = Platform.isDisableAnimations ? AnimatedMock : AnimatedDrivers;

// Host wrappers for `Animated.View` / `Text` / `Image` held as component values
const AnimatedView = createAnimatedComponent('view');
const AnimatedText = createAnimatedComponent('text');
const AnimatedImage = createAnimatedComponent('image');

export const Animated = {
  View: AnimatedView,
  Text: AnimatedText,
  Image: AnimatedImage,
  get FlatList(): IAnimatedFlatList {
    animatedFlatList ??=
      createAnimatedComponent<ComponentProps<typeof FlatList>>(FlatList);
    return animatedFlatList;
  },
  get SectionList(): IAnimatedSectionList {
    animatedSectionList ??=
      createAnimatedComponent<ComponentProps<typeof SectionList>>(SectionList);
    return animatedSectionList;
  },
  createAnimatedComponent,
  ...drivers,
};
