import { createState } from '@symbiote-native/angular/port-runtime';
import { computed } from '@angular/core';
import type * as ReactNative from 'react-native';
import type {
  OnPageScrollEventData as PagerViewOnPageScrollEventData,
  OnPageSelectedEventData as PagerViewOnPageSelectedEventData,
  OnPageScrollStateChangedEventData as PageScrollStateChangedNativeEventData,
} from '../core/PagerViewNativeComponent';
type PageScrollStateChangedNativeEvent =
  ReactNative.NativeSyntheticEvent<PageScrollStateChangedNativeEventData>;
import { PagerView, type PagerViewRef, type SetPageOptions } from './PagerView';
import { Animated } from '@symbiote-native/angular';
export type UsePagerViewProps = ReturnType<typeof injectPagerView>;
const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);
type UsePagerViewParams = {
  pagesAmount: number;
};
export function injectPagerView(
  { pagesAmount }: UsePagerViewParams = {
    pagesAmount: 0,
  },
) {
  const ref: {
    current: PagerViewRef | null;
  } = {
    current: null,
  };
  const [pages, setPages] = createState<number[]>(
    new Array(pagesAmount).fill('').map((_v, index) => index),
  );
  const [activePage, setActivePage] = createState(0);
  const [isAnimated, setIsAnimated] = createState(true);
  const [overdragEnabled, setOverdragEnabled] = createState(false);
  const [scrollEnabled, setScrollEnabled] = createState(true);
  const [scrollState, setScrollState] = createState('idle');
  const [progress, setProgress] = createState({
    position: 0,
    offset: 0,
  });
  const onPageScrollOffset = new Animated.Value(0);
  const onPageScrollPosition = new Animated.Value(0);
  const onPageSelectedPosition = new Animated.Value(0);
  const setPage = (page: number, options?: SetPageOptions) =>
    isAnimated()
      ? ref.current?.setPage(page, options)
      : ref.current?.setPageWithoutAnimation(page);
  const addPage = () => {
    setPages(prevPages => {
      return [...prevPages, prevPages.length];
    });
  };
  const removePage = () => {
    setPages(prevPages => {
      if (prevPages.length === 1) {
        return prevPages;
      }
      return prevPages.slice(0, prevPages.length - 1);
    });
  };
  const toggleAnimation = () => setIsAnimated(animated => !animated);
  const toggleScroll = () => setScrollEnabled(enabled => !enabled);
  const toggleOverdrag = () => setOverdragEnabled(enabled => !enabled);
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
          setActivePage(position);
        },
        useNativeDriver: true,
      },
    ),
  );
  const onPageScrollStateChanged = (e: PageScrollStateChangedNativeEvent) => {
    setScrollState(e.nativeEvent.pageScrollState);
  };
  return computed(() => ({
    ref,
    activePage: activePage(),
    isAnimated: isAnimated(),
    pages: pages(),
    scrollState: scrollState(),
    scrollEnabled: scrollEnabled(),
    progress: progress(),
    overdrag: overdragEnabled(),
    setPage,
    addPage,
    removePage,
    toggleScroll,
    toggleAnimation,
    setProgress,
    onPageScroll: onPageScroll(),
    onPageSelected: onPageSelected(),
    onPageScrollStateChanged,
    toggleOverdrag,
    AnimatedPagerView,
    PagerView,
  }));
}
