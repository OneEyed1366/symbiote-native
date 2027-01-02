import { createSetter } from '@symbiote-native/engine/port-runtime';
import type * as ReactNative from 'react-native';
import type {
  OnPageScrollEventData as PagerViewOnPageScrollEventData,
  OnPageSelectedEventData as PagerViewOnPageSelectedEventData,
  OnPageScrollStateChangedEventData as PageScrollStateChangedNativeEventData,
} from '../core/PagerViewNativeComponent';
type PageScrollStateChangedNativeEvent =
  ReactNative.NativeSyntheticEvent<PageScrollStateChangedNativeEventData>;
import { PagerView, type PagerViewRef, type SetPageOptions } from './PagerView';
import { Animated } from '@symbiote-native/svelte';
export type UsePagerViewProps = ReturnType<typeof usePagerView>;
const AnimatedPagerView = PagerView;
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
  let pages = $state.raw<number[]>(
    new Array(pagesAmount).fill('').map((_v, index) => index),
  );
  let activePage = $state.raw(0);
  let isAnimated = $state.raw(true);
  let overdragEnabled = $state.raw(false);
  let scrollEnabled = $state.raw(true);
  let scrollState = $state.raw('idle');
  let progress = $state.raw({
    position: 0,
    offset: 0,
  });
  const setProgress = createSetter(
    () => progress,
    _next => {
      progress = _next;
    },
  );
  const onPageScrollOffset = new Animated.Value(0);
  const onPageScrollPosition = new Animated.Value(0);
  const onPageSelectedPosition = new Animated.Value(0);
  const setPage = (page: number, options?: SetPageOptions) =>
    isAnimated
      ? ref.current?.setPage(page, options)
      : ref.current?.setPageWithoutAnimation(page);
  const addPage = () => {
    pages = (prevPages => {
      return [...prevPages, prevPages.length];
    })(pages);
  };
  const removePage = () => {
    pages = (prevPages => {
      if (prevPages.length === 1) {
        return prevPages;
      }
      return prevPages.slice(0, prevPages.length - 1);
    })(pages);
  };
  const toggleAnimation = () =>
    (isAnimated = (animated => !animated)(isAnimated));
  const toggleScroll = () =>
    (scrollEnabled = (enabled => !enabled)(scrollEnabled));
  const toggleOverdrag = () =>
    (overdragEnabled = (enabled => !enabled)(overdragEnabled));
  const onPageScroll = $derived.by(() =>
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
  const onPageSelected = $derived.by(() =>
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
          activePage = position;
        },
        useNativeDriver: true,
      },
    ),
  );
  const onPageScrollStateChanged = (e: PageScrollStateChangedNativeEvent) => {
    scrollState = e.nativeEvent.pageScrollState;
  };
  return {
    get current() {
      return {
        ref,
        activePage: activePage,
        isAnimated: isAnimated,
        pages: pages,
        scrollState: scrollState,
        scrollEnabled: scrollEnabled,
        progress: progress,
        overdrag: overdragEnabled,
        setPage,
        addPage,
        removePage,
        toggleScroll,
        toggleAnimation,
        setProgress,
        onPageScroll: onPageScroll,
        onPageSelected: onPageSelected,
        onPageScrollStateChanged,
        toggleOverdrag,
        AnimatedPagerView,
        PagerView,
      };
    },
  };
}
