import { deduceLayoutDirection as resolveLayoutDirection } from '../core/utils';
import { createElement } from "react";
import React, { useImperativeHandle, useRef } from 'react';
import { I18nManager, Keyboard, Platform } from "@symbiote-native/react";
import type * as ReactNative from 'react-native';
import { useLazyPages } from './useLazyPages';
import { childrenWithOverriddenStyle } from './utils';
import { Commands as PagerViewNativeCommands, type OnPageScrollEventData, type OnPageScrollStateChangedEventData, type OnPageSelectedEventData, type NativeProps, type ISetPageOptions, type IPagerViewMethods, type IPagerViewRef } from '../core/PagerViewNativeComponent';
const PagerViewNativeComponent = "RNCViewPager";
export type { ISetPageOptions as SetPageOptions, IPagerViewMethods as PagerViewMethods, IPagerViewRef as PagerViewRef };
type ILazyProps = {
  lazy?: boolean;
  lazyPreloadDistance?: number;
  renderLazyPlaceholder?: (index: number) => React.ReactNode;
};
export type IPagerViewProps = Omit<NativeProps, 'layoutDirection'> & ILazyProps & {
  children?: React.ReactNode;
  layoutDirection?: 'ltr' | 'rtl' | 'locale';
  ref?: React.Ref<IPagerViewRef>;
};
export type { IPagerViewProps as PagerViewProps };
type INativeInstance = import("@symbiote-native/react").IHostInstance;
function bindCommand<Args extends unknown[]>(ref: React.RefObject<INativeInstance | null>, command: (view: INativeInstance, ...args: Args) => void) {
  return (...args: Args) => {
    if (ref.current) {
      command(ref.current, ...args);
    }
  };
}
function deduceLayoutDirection(layoutDirection: IPagerViewProps['layoutDirection']) {
  return resolveLayoutDirection(layoutDirection, I18nManager.isRTL);
}
export function PagerView({
  ref,
  lazy = false,
  lazyPreloadDistance = 1,
  renderLazyPlaceholder,
  ...props
}: IPagerViewProps) {
  const nativeRef = useRef<INativeInstance>(null);
  const isScrolling = useRef(false);
  const {
    children,
    setCurrent,
    onScroll,
    onSelect
  } = useLazyPages({
    lazy,
    preloadDistance: lazyPreloadDistance,
    initialPage: props.initialPage ?? 0,
    children: props.children,
    renderPlaceholder: renderLazyPlaceholder
  });
  useImperativeHandle<IPagerViewRef | null, IPagerViewRef | null>(ref, () => {
    const instance = nativeRef.current;
    if (!instance) {
      return null;
    }
    const setPage = bindCommand(nativeRef, PagerViewNativeCommands.setPage);
    return Object.assign(instance, {
      setPage: (selectedPage: number, options?: ISetPageOptions) => {
        setCurrent?.(selectedPage);
        setPage(selectedPage, options?.animation ?? 'scroll');
      },
      setPageWithoutAnimation: (selectedPage: number) => {
        setCurrent?.(selectedPage);
        bindCommand(nativeRef, PagerViewNativeCommands.setPageWithoutAnimation)(selectedPage);
      },
      setScrollEnabled: bindCommand(nativeRef, PagerViewNativeCommands.setScrollEnabledImperatively),
      pagerView: instance
    });
  }, [setCurrent]);
  const onPageScroll = (e: ReactNative.NativeSyntheticEvent<OnPageScrollEventData>) => {
    props.onPageScroll?.(e);
    onScroll(e.nativeEvent.position, e.nativeEvent.offset, isScrolling.current);
  };
  const onPageScrollStateChanged = (e: ReactNative.NativeSyntheticEvent<OnPageScrollStateChangedEventData>) => {
    props.onPageScrollStateChanged?.(e);
    isScrolling.current = e.nativeEvent.pageScrollState === 'dragging';
    if (isScrolling.current && Platform.OS === 'android' && props.keyboardDismissMode === 'on-drag') {
      Keyboard.dismiss();
    }
  };
  const onPageSelected = (e: ReactNative.NativeSyntheticEvent<OnPageSelectedEventData>) => {
    props.onPageSelected?.(e);
    onSelect(e.nativeEvent.position);
  };
  const onMoveShouldSetResponderCapture = (e: Parameters<NonNullable<typeof props.onMoveShouldSetResponderCapture>>[0]) => isScrolling.current || !!props.onMoveShouldSetResponderCapture?.(e);
  const iosPageMargin = Platform.OS === 'ios' ? props.pageMargin ?? 0 : 0;
  return createElement(PagerViewNativeComponent, {
    ...props,
    ref: nativeRef,
    style: [props.style, iosPageMargin ? {
      marginHorizontal: -iosPageMargin / 2
    } : null],
    layoutDirection: deduceLayoutDirection(props.layoutDirection),
    onPageScroll: lazy ? onPageScroll : props.onPageScroll,
    onPageScrollStateChanged: onPageScrollStateChanged,
    onPageSelected: lazy ? onPageSelected : props.onPageSelected,
    onMoveShouldSetResponderCapture: onMoveShouldSetResponderCapture,
    children: childrenWithOverriddenStyle(children, iosPageMargin)
  });
}
