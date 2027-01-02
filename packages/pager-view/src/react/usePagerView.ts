import type * as ReactNative from 'react-native';
import type {
  OnPageScrollEventData as PagerViewOnPageScrollEventData,
  OnPageSelectedEventData as PagerViewOnPageSelectedEventData,
  OnPageScrollStateChangedEventData as PageScrollStateChangedNativeEventData,
} from '../core/PagerViewNativeComponent';
import { PagerView, type PagerViewRef, type SetPageOptions } from './PagerView';
import { Animated } from '@symbiote-native/react';
import { useCallback, useMemo, useRef, useState } from 'react';
type IPageScrollStateChangedNativeEvent =
  ReactNative.NativeSyntheticEvent<PageScrollStateChangedNativeEventData>;
type IUsePagerViewProps = ReturnType<typeof usePagerView>;
export type { IUsePagerViewProps as UsePagerViewProps };
const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);
type IUsePagerViewParams = {
  pagesAmount: number;
};
export function usePagerView(
  { pagesAmount }: IUsePagerViewParams = {
    pagesAmount: 0,
  },
) {
  const ref = useRef<PagerViewRef>(null);
  const [pages, setPages] = useState<number[]>(
    new Array(pagesAmount).fill('').map((_v, index) => index),
  );
  const [activePage, setActivePage] = useState(0);
  const [isAnimated, setIsAnimated] = useState(true);
  const [overdragEnabled, setOverdragEnabled] = useState(false);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [scrollState, setScrollState] = useState('idle');
  const [progress, setProgress] = useState({
    position: 0,
    offset: 0,
  });
  const setPage = useCallback(
    (page: number, options?: SetPageOptions) =>
      isAnimated
        ? ref.current?.setPage(page, options)
        : ref.current?.setPageWithoutAnimation(page),
    [isAnimated],
  );
  const addPage = useCallback(() => {
    setPages(prevPages => {
      return [...prevPages, prevPages.length];
    });
  }, []);
  const removePage = useCallback(() => {
    setPages(prevPages => {
      if (prevPages.length === 1) {
        return prevPages;
      }
      return prevPages.slice(0, -1);
    });
  }, []);
  const toggleAnimation = useCallback(
    () => setIsAnimated(animated => !animated),
    [],
  );
  const toggleScroll = useCallback(
    () => setScrollEnabled(enabled => !enabled),
    [],
  );
  const toggleOverdrag = useCallback(
    () => setOverdragEnabled(enabled => !enabled),
    [],
  );
  const onPageScrollOffset = useRef(new Animated.Value(0)).current;
  const onPageScrollPosition = useRef(new Animated.Value(0)).current;
  const onPageScroll = useMemo(
    () =>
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
    [onPageScrollOffset, onPageScrollPosition],
  );
  const onPageSelectedPosition = useRef(new Animated.Value(0)).current;
  const onPageSelected = useMemo(
    () =>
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
    [onPageSelectedPosition],
  );
  const onPageScrollStateChanged = useCallback(
    (e: IPageScrollStateChangedNativeEvent) => {
      setScrollState(e.nativeEvent.pageScrollState);
    },
    [],
  );
  return {
    ref,
    activePage,
    isAnimated,
    pages,
    scrollState,
    scrollEnabled,
    progress,
    overdrag: overdragEnabled,
    setPage,
    addPage,
    removePage,
    toggleScroll,
    toggleAnimation,
    setProgress,
    onPageScroll,
    onPageSelected,
    onPageScrollStateChanged,
    toggleOverdrag,
    AnimatedPagerView,
    PagerView,
  };
}
