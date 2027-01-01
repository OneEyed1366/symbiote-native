import { deduceLayoutDirection as resolveLayoutDirection } from '../core/utils';
import { hostInstance } from '@symbiote-native/vue/port-runtime';
import { mountHandle } from '@symbiote-native/vue/port-runtime';
import { computed, defineComponent, h } from '@vue/runtime-core';
import type { VNodeChild } from '@vue/runtime-core';
import type React from "react";
import { I18nManager, Keyboard, Platform } from "@symbiote-native/vue";
import { useLazyPages } from './useLazyPages';
import { childrenWithOverriddenStyle } from './utils';
import { Commands as PagerViewNativeCommands, type OnPageScrollEventData, type OnPageScrollStateChangedEventData, type OnPageSelectedEventData, type NativeProps as _NativePropsCodegen } from '../core/PagerViewNativeComponent';
const PagerViewNativeComponent = "RNCViewPager";
type INativeProps = { [Key in keyof _NativePropsCodegen]: _NativePropsCodegen[Key] extends infer Handler ? Handler extends ((event: infer Event, ...rest: infer Rest) => infer Result) ? Event extends import('react-native').NativeSyntheticEvent<infer Payload> ? (event: import("@symbiote-native/vue").INativeSyntheticEvent<Payload>, ...rest: Rest) => Result : Handler : Handler : never };
type ISetPageOptions = {
  animation?: 'scroll' | 'direct';
};
type IPagerViewMethods = {
  setPage: (selectedPage: number, options?: ISetPageOptions) => void;
  setPageWithoutAnimation: (selectedPage: number) => void;
  setScrollEnabled: (scrollEnabled: boolean) => void;
  pagerView: import("@symbiote-native/vue").IHostInstance;
};
type IPagerViewRef = import("@symbiote-native/vue").IHostInstance & IPagerViewMethods;
type ILazyProps = {
  lazy?: boolean;
  lazyPreloadDistance?: number;
  renderLazyPlaceholder?: (index: number) => VNodeChild;
};
type IPagerViewProps = Omit<INativeProps, 'layoutDirection'> & ILazyProps & {
  layoutDirection?: 'ltr' | 'rtl' | 'locale';
};
type INativeInstance = import("@symbiote-native/vue").IHostInstance;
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
export const PagerView = defineComponent((props: IPagerViewProps, {
  slots,
  expose
}) => {
  const nativeRef: {
    current: import("@symbiote-native/vue").IHostInstance | null;
  } = {
    current: null
  };
  const _useLazyPages = useLazyPages(computed(() => ({
    lazy: props.lazy === undefined ? false : props.lazy,
    preloadDistance: props.lazyPreloadDistance === undefined ? 1 : props.lazyPreloadDistance,
    initialPage: props.initialPage ?? 0,
    children: slots.default?.(),
    renderPlaceholder: props.renderLazyPlaceholder
  })));
  const _readHandle = mountHandle(() => {
    const _setCurrent = _useLazyPages.value.setCurrent;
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
  }, [() => _useLazyPages.value.setCurrent]);
  const handle = {
    get "measure"() {
      return _readHandle("measure");
    },
    get "measureInWindow"() {
      return _readHandle("measureInWindow");
    },
    get "measureLayout"() {
      return _readHandle("measureLayout");
    },
    get "setNativeProps"() {
      return _readHandle("setNativeProps");
    },
    get "focus"() {
      return _readHandle("focus");
    },
    get "blur"() {
      return _readHandle("blur");
    },
    get "setPage"() {
      return _readHandle("setPage");
    },
    get "setPageWithoutAnimation"() {
      return _readHandle("setPageWithoutAnimation");
    },
    get "setScrollEnabled"() {
      return _readHandle("setScrollEnabled");
    },
    get "pagerView"() {
      return _readHandle("pagerView");
    }
  };
  expose(handle);
  const isScrolling = {
    current: false
  };
  const onPageScroll = (e: import("@symbiote-native/vue").INativeSyntheticEvent<OnPageScrollEventData>) => {
    props.onPageScroll?.(e);
    _useLazyPages.value.onScroll(e.nativeEvent.position, e.nativeEvent.offset, isScrolling.current);
  };
  const onPageScrollStateChanged = (e: import("@symbiote-native/vue").INativeSyntheticEvent<OnPageScrollStateChangedEventData>) => {
    props.onPageScrollStateChanged?.(e);
    isScrolling.current = e.nativeEvent.pageScrollState === 'dragging';
    if (isScrolling.current && Platform.OS === 'android' && props.keyboardDismissMode === 'on-drag') {
      Keyboard.dismiss();
    }
  };
  const onPageSelected = (e: import("@symbiote-native/vue").INativeSyntheticEvent<OnPageSelectedEventData>) => {
    props.onPageSelected?.(e);
    _useLazyPages.value.onSelect(e.nativeEvent.position);
  };
  const onMoveShouldSetResponderCapture = (e: Parameters<NonNullable<IPagerViewProps["onMoveShouldSetResponderCapture"]>>[0]) => isScrolling.current || !!props.onMoveShouldSetResponderCapture?.(e);
  const iosPageMargin = computed(() => Platform.OS === 'ios' ? props.pageMargin ?? 0 : 0);
  return () => h(PagerViewNativeComponent, {
    initialPage: props.initialPage,
    keyboardDismissMode: props.keyboardDismissMode,
    pageMargin: props.pageMargin,
    style: [props.style, iosPageMargin.value ? {
      marginHorizontal: -iosPageMargin.value / 2
    } : null],
    layoutDirection: deduceLayoutDirection(props.layoutDirection),
    onPageScroll: (props.lazy === undefined ? false : props.lazy) ? onPageScroll : props.onPageScroll,
    onPageScrollStateChanged: onPageScrollStateChanged,
    onPageSelected: (props.lazy === undefined ? false : props.lazy) ? onPageSelected : props.onPageSelected,
    onMoveShouldSetResponderCapture: onMoveShouldSetResponderCapture,
    ref: node => {
      nativeRef.current = hostInstance(node) ?? null;
    }
  }, [childrenWithOverriddenStyle(_useLazyPages.value.children, iosPageMargin.value)]);
}, {
  name: "PagerView",
  props: ["lazy", "lazyPreloadDistance", "renderLazyPlaceholder", "initialPage", "onPageScroll", "onPageScrollStateChanged", "keyboardDismissMode", "onPageSelected", "onMoveShouldSetResponderCapture", "pageMargin", "style", "layoutDirection"]
});
export type PagerView = IPagerViewRef;
export type {
  ISetPageOptions as SetPageOptions,
  IPagerViewMethods as PagerViewMethods,
  IPagerViewRef as PagerViewRef,
  IPagerViewProps as PagerViewProps,
};
