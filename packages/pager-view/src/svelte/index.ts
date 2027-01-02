import type * as ReactNative from 'react-native';
import { PagerView } from './PagerView';
export { PagerView };
export { DrawNode, pageSnippet } from '@symbiote-native/svelte/port-runtime';
export { drawData } from '@symbiote-native/engine/port-runtime';
export default PagerView;
export type {
  PagerViewMethods,
  PagerViewProps,
  PagerViewRef,
  SetPageOptions,
} from './PagerView';
export { usePagerView } from './usePagerView.runes.svelte';
export type { UsePagerViewProps } from './usePagerView.runes.svelte';
import type {
  OnPageScrollEventData as PagerViewOnPageScrollEventData,
  OnPageSelectedEventData as PagerViewOnPageSelectedEventData,
  OnPageScrollStateChangedEventData as PageScrollStateChangedNativeEventData,
} from '../core/PagerViewNativeComponent';
export type {
  PagerViewOnPageScrollEventData,
  PagerViewOnPageSelectedEventData,
  PageScrollStateChangedNativeEventData,
};
type IPagerViewOnPageScrollEvent =
  ReactNative.NativeSyntheticEvent<PagerViewOnPageScrollEventData>;
type IPagerViewOnPageSelectedEvent =
  ReactNative.NativeSyntheticEvent<PagerViewOnPageSelectedEventData>;
type IPageScrollStateChangedNativeEvent =
  ReactNative.NativeSyntheticEvent<PageScrollStateChangedNativeEventData>;
export type { IPagerViewOnPageScrollEvent as PagerViewOnPageScrollEvent };
export type { IPagerViewOnPageSelectedEvent as PagerViewOnPageSelectedEvent };
export type { IPageScrollStateChangedNativeEvent as PageScrollStateChangedNativeEvent };
