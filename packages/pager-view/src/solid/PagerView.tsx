import { deduceLayoutDirection as resolveLayoutDirection } from '../core/utils';
import { NativeView } from '@symbiote-native/solid/port-runtime';
import { runEffect } from '@symbiote-native/solid/port-runtime';
import { createMemo, splitProps } from 'solid-js';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import type React from "react";
import { I18nManager, Keyboard, Platform } from "@symbiote-native/solid";
import { useLazyPages } from './useLazyPages';
import { childrenWithOverriddenStyle } from './utils';
import { Commands as PagerViewNativeCommands, type OnPageScrollEventData, type OnPageScrollStateChangedEventData, type OnPageSelectedEventData, type NativeProps as _NativePropsCodegen, type ISetPageOptions, type IPagerViewMethods, type IPagerViewRef } from '../core/PagerViewNativeComponent';
const PagerViewNativeComponent = "RNCViewPager";
type INativeProps = { [Key in keyof _NativePropsCodegen]: _NativePropsCodegen[Key] extends infer Handler ? Handler extends ((event: infer Event, ...rest: infer Rest) => infer Result) ? Event extends import('react-native').NativeSyntheticEvent<infer Payload> ? (event: import("@symbiote-native/solid").INativeSyntheticEvent<Payload>, ...rest: Rest) => Result : Handler : Handler : never };
export type { ISetPageOptions as SetPageOptions, IPagerViewMethods as PagerViewMethods, IPagerViewRef as PagerViewRef };
type ILazyProps = {
  lazy?: boolean;
  lazyPreloadDistance?: number;
  renderLazyPlaceholder?: (index: number) => JSX.Element;
};
export type IPagerViewProps = Omit<INativeProps, 'layoutDirection'> & ILazyProps & {
  children?: JSX.Element;
  layoutDirection?: 'ltr' | 'rtl' | 'locale';
  ref?: React.Ref<IPagerViewRef>;
};
export type { IPagerViewProps as PagerViewProps };
type INativeInstance = import("@symbiote-native/solid").IHostInstance;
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
export const PagerView = (_props: IPagerViewProps & {
  ref?: (handle: IPagerViewRef | null | null) => void;
}) => {
  const [, props] = splitProps(_props, ["lazy", "lazyPreloadDistance", "renderLazyPlaceholder", "ref"]);
  const nativeRef: {
    current: import("@symbiote-native/solid").IHostInstance | null;
  } = {
    current: null
  };
  const _useLazyPages = useLazyPages(createMemo(() => ({
    lazy: _props.lazy === undefined ? false : _props.lazy,
    preloadDistance: _props.lazyPreloadDistance === undefined ? 1 : _props.lazyPreloadDistance,
    initialPage: splitProps(_props, ["lazy", "lazyPreloadDistance", "renderLazyPlaceholder", "ref"])[1].initialPage ?? 0,
    children: splitProps(_props, ["lazy", "lazyPreloadDistance", "renderLazyPlaceholder", "ref"])[1].children,
    renderPlaceholder: _props.renderLazyPlaceholder
  })));
  runEffect(() => {
    const _setCurrent = _useLazyPages().setCurrent;
    const _publishHandle = _props.ref;
    if (!_publishHandle) return;
    _publishHandle((() => {
      const instance = nativeRef.current;
      if (!instance) {
        return null;
      }
      const setPage = bindCommand(nativeRef, PagerViewNativeCommands.setPage);
      return Object.assign(instance, {
        setPage: (selectedPage: number, options?: ISetPageOptions) => {
          _setCurrent?.(selectedPage);
          setPage(selectedPage, options?.animation ?? 'scroll');
        },
        setPageWithoutAnimation: (selectedPage: number) => {
          _setCurrent?.(selectedPage);
          bindCommand(nativeRef, PagerViewNativeCommands.setPageWithoutAnimation)(selectedPage);
        },
        setScrollEnabled: bindCommand(nativeRef, PagerViewNativeCommands.setScrollEnabledImperatively),
        pagerView: instance
      });
    })());
    return () => _publishHandle(null);
  }, [() => _props.ref, () => _useLazyPages().setCurrent]);
  const isScrolling = {
    current: false
  };
  const onPageScroll = (e: import("@symbiote-native/solid").INativeSyntheticEvent<OnPageScrollEventData>) => {
    props.onPageScroll?.(e);
    _useLazyPages().onScroll(e.nativeEvent.position, e.nativeEvent.offset, isScrolling.current);
  };
  const onPageScrollStateChanged = (e: import("@symbiote-native/solid").INativeSyntheticEvent<OnPageScrollStateChangedEventData>) => {
    props.onPageScrollStateChanged?.(e);
    isScrolling.current = e.nativeEvent.pageScrollState === 'dragging';
    if (isScrolling.current && Platform.OS === 'android' && props.keyboardDismissMode === 'on-drag') {
      Keyboard.dismiss();
    }
  };
  const onPageSelected = (e: import("@symbiote-native/solid").INativeSyntheticEvent<OnPageSelectedEventData>) => {
    props.onPageSelected?.(e);
    _useLazyPages().onSelect(e.nativeEvent.position);
  };
  const onMoveShouldSetResponderCapture = (e: Parameters<NonNullable<typeof props.onMoveShouldSetResponderCapture>>[0]) => isScrolling.current || !!props.onMoveShouldSetResponderCapture?.(e);
  const iosPageMargin = createMemo(() => Platform.OS === 'ios' ? props.pageMargin ?? 0 : 0);
  return <NativeView view={PagerViewNativeComponent} {...props} ref={(node: import("@symbiote-native/solid").IHostInstance) => {
    nativeRef.current = node;
  }} style={[props.style, iosPageMargin() ? {
    marginHorizontal: -iosPageMargin() / 2
  } : null]} layoutDirection={deduceLayoutDirection(props.layoutDirection)} onPageScroll={(_props.lazy === undefined ? false : _props.lazy) ? onPageScroll : props.onPageScroll} onPageScrollStateChanged={onPageScrollStateChanged} onPageSelected={(_props.lazy === undefined ? false : _props.lazy) ? onPageSelected : props.onPageSelected} onMoveShouldSetResponderCapture={onMoveShouldSetResponderCapture} children={childrenWithOverriddenStyle(_useLazyPages().children, iosPageMargin())} />;
};
