import type * as ReactNative from 'react-native';
import { PagerView } from './PagerView';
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
export type PagerViewOnPageScrollEvent =
  ReactNative.NativeSyntheticEvent<PagerViewOnPageScrollEventData>;
export type PagerViewOnPageSelectedEvent =
  ReactNative.NativeSyntheticEvent<PagerViewOnPageSelectedEventData>;
export type PageScrollStateChangedNativeEvent =
  ReactNative.NativeSyntheticEvent<PageScrollStateChangedNativeEventData>;
