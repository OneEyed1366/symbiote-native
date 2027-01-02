import { createSetter } from '@symbiote-native/engine/port-runtime';
import { computed, shallowRef } from '@vue/runtime-core';
import type * as ReactNative from 'react-native';
import type {
  OnPageScrollEventData as PagerViewOnPageScrollEventData,
  OnPageSelectedEventData as PagerViewOnPageSelectedEventData,
  OnPageScrollStateChangedEventData as PageScrollStateChangedNativeEventData,
} from '../core/PagerViewNativeComponent';
type PageScrollStateChangedNativeEvent =
  ReactNative.NativeSyntheticEvent<PageScrollStateChangedNativeEventData>;
import { PagerView, type PagerViewRef, type SetPageOptions } from './PagerView';
import { Animated } from '@symbiote-native/vue';
export type UsePagerViewProps = ReturnType<typeof usePagerView>;
const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);
type UsePagerViewParams = {
  pagesAmount: number;
};
export function usePagerView(
  { pagesAmount }: UsePagerViewParams = {
    pagesAmount: 0,
  },
) {
  const ref: {
    current: PagerViewRef | null;
  } = {
    current: null,
  };
  const pages = shallowRef<number[]>(
    new Array(pagesAmount).fill('').map((_v, index) => index),
  );
  const activePage = shallowRef(0);
  const isAnimated = shallowRef(true);
  const overdragEnabled = shallowRef(false);
  const scrollEnabled = shallowRef(true);
  const scrollState = shallowRef('idle');
  const progress = shallowRef({
    position: 0,
    offset: 0,
  });
  const setProgress = createSetter(
    () => progress.value,
    _next => {
      progress.value = _next;
    },
  );
  const onPageScrollOffset = new Animated.Value(0);
  const onPageScrollPosition = new Animated.Value(0);
  const onPageSelectedPosition = new Animated.Value(0);
  const setPage = (page: number, options?: SetPageOptions) =>
    isAnimated.value
      ? ref.current?.setPage(page, options)
      : ref.current?.setPageWithoutAnimation(page);
  const addPage = () => {
    pages.value = (prevPages => {
      return [...prevPages, prevPages.length];
    })(pages.value);
  };
  const removePage = () => {
    pages.value = (prevPages => {
      if (prevPages.length === 1) {
        return prevPages;
      }
      return prevPages.slice(0, prevPages.length - 1);
    })(pages.value);
  };
  const toggleAnimation = () =>
    (isAnimated.value = (animated => !animated)(isAnimated.value));
  const toggleScroll = () =>
    (scrollEnabled.value = (enabled => !enabled)(scrollEnabled.value));
  const toggleOverdrag = () =>
    (overdragEnabled.value = (enabled => !enabled)(overdragEnabled.value));
  const onPageScroll = computed(() =>
    Animated.event<PagerViewOnPageScrollEventData>(
      [
        {
          nativeEvent: {
            offset: onPageScrollOffset,
            position: onPageScrollPosition,
          },
        },
      ],
      {
        listener: ({ nativeEvent: { offset, position } }) => {
          setProgress({
            position,
            offset,
          });
        },
        useNativeDriver: true,
      },
    ),
  );
  const onPageSelected = computed(() =>
    Animated.event<PagerViewOnPageSelectedEventData>(
      [
        {
          nativeEvent: {
            position: onPageSelectedPosition,
          },
        },
      ],
      {
        listener: ({ nativeEvent: { position } }) => {
          activePage.value = position;
        },
        useNativeDriver: true,
      },
    ),
  );
  const onPageScrollStateChanged = (e: PageScrollStateChangedNativeEvent) => {
    scrollState.value = e.nativeEvent.pageScrollState;
  };
  return computed(() => ({
    ref,
    activePage: activePage.value,
    isAnimated: isAnimated.value,
    pages: pages.value,
    scrollState: scrollState.value,
    scrollEnabled: scrollEnabled.value,
    progress: progress.value,
    overdrag: overdragEnabled.value,
    setPage,
    addPage,
    removePage,
    toggleScroll,
    toggleAnimation,
    setProgress,
    onPageScroll: onPageScroll.value,
    onPageSelected: onPageSelected.value,
    onPageScrollStateChanged,
    toggleOverdrag,
    AnimatedPagerView,
    PagerView,
  }));
}
