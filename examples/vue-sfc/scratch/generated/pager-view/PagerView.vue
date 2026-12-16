<script setup lang="ts">
import { computed, useSlots } from 'vue';
import { DrawNode } from './draw-node';
import { hostInstance } from './host-instance';
import { mountHandle } from './native-handle';
import { Keyboard } from '@symbiote-native/vue';
import { Commands as PagerViewNativeCommands } from './PagerViewNativeComponent';
import './PagerViewNativeComponent';
import { Platform } from '@symbiote-native/vue';
import { childrenWithOverriddenStyle } from './utils';
import { useLazyPages } from './useLazyPages';
import { bindCommand, deduceLayoutDirection } from './PagerView';
import type { OnPageScrollEventData } from './PagerViewNativeComponent';
import type { OnPageScrollStateChangedEventData } from './PagerViewNativeComponent';
import type { OnPageSelectedEventData } from './PagerViewNativeComponent';
import type { PagerViewProps, SetPageOptions } from './PagerView';

const {
  lazy = false,
  lazyPreloadDistance = 1,
  renderLazyPlaceholder = undefined,
  initialPage = undefined,
  onPageScroll: _onPageScroll = undefined,
  onPageScrollStateChanged: _onPageScrollStateChanged = undefined,
  keyboardDismissMode = undefined,
  onPageSelected: _onPageSelected = undefined,
  onMoveShouldSetResponderCapture: _onMoveShouldSetResponderCapture = undefined,
  pageMargin = undefined,
  style = undefined,
  layoutDirection = undefined
} = defineProps<{
  lazy?: PagerViewProps["lazy"];
  lazyPreloadDistance?: PagerViewProps["lazyPreloadDistance"];
  renderLazyPlaceholder?: PagerViewProps["renderLazyPlaceholder"];
  initialPage?: PagerViewProps["initialPage"];
  onPageScroll?: PagerViewProps["onPageScroll"];
  onPageScrollStateChanged?: PagerViewProps["onPageScrollStateChanged"];
  keyboardDismissMode?: PagerViewProps["keyboardDismissMode"];
  onPageSelected?: PagerViewProps["onPageSelected"];
  onMoveShouldSetResponderCapture?: PagerViewProps["onMoveShouldSetResponderCapture"];
  pageMargin?: PagerViewProps["pageMargin"];
  style?: PagerViewProps["style"];
  layoutDirection?: PagerViewProps["layoutDirection"];
}>();
const slots = useSlots();
const nativeRef: {
  current: import("@symbiote-native/vue").IHostInstance | null;
} = {
  current: null
};
const isScrolling = {
  current: false
};
const _useLazyPages = useLazyPages(computed(() => ({
  lazy,
  preloadDistance: lazyPreloadDistance,
  initialPage: initialPage ?? 0,
  children: slots.default?.(),
  renderPlaceholder: renderLazyPlaceholder
})));
const children = computed(() => _useLazyPages.value.children);
const setCurrent = computed(() => _useLazyPages.value.setCurrent);
const onScroll = computed(() => _useLazyPages.value.onScroll);
const onSelect = computed(() => _useLazyPages.value.onSelect);
const _readHandle = mountHandle(() => {
  const instance = nativeRef.current;
  if (!instance) {
    return null;
  }
  const setPage = bindCommand(nativeRef, PagerViewNativeCommands.setPage);
  return Object.assign(instance, {
    setPage: (selectedPage: number, options?: SetPageOptions) => {
      setCurrent.value?.(selectedPage);
      setPage(selectedPage, options?.animation ?? 'scroll');
    },
    setPageWithoutAnimation: (selectedPage: number) => {
      setCurrent.value?.(selectedPage);
      bindCommand(nativeRef, PagerViewNativeCommands.setPageWithoutAnimation)(selectedPage);
    },
    setScrollEnabled: bindCommand(nativeRef, PagerViewNativeCommands.setScrollEnabledImperatively),
    pagerView: instance
  });
}, [() => setCurrent.value]);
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
defineExpose(handle);
const onPageScroll = (e: import("@symbiote-native/vue").INativeSyntheticEvent<OnPageScrollEventData>) => {
  _onPageScroll?.(e);
  onScroll.value(e.nativeEvent.position, e.nativeEvent.offset, isScrolling.current);
};
const onPageScrollStateChanged = (e: import("@symbiote-native/vue").INativeSyntheticEvent<OnPageScrollStateChangedEventData>) => {
  _onPageScrollStateChanged?.(e);
  isScrolling.current = e.nativeEvent.pageScrollState === 'dragging';
  if (isScrolling.current && Platform.OS === 'android' && keyboardDismissMode === 'on-drag') {
    Keyboard.dismiss();
  }
};
const onPageSelected = (e: import("@symbiote-native/vue").INativeSyntheticEvent<OnPageSelectedEventData>) => {
  _onPageSelected?.(e);
  onSelect.value(e.nativeEvent.position);
};
const onMoveShouldSetResponderCapture = (e: Parameters<NonNullable<PagerViewProps["onMoveShouldSetResponderCapture"]>>[0]) => isScrolling.current || !!_onMoveShouldSetResponderCapture?.(e);
const iosPageMargin = computed(() => Platform.OS === 'ios' ? pageMargin ?? 0 : 0);
const _nativeView2 = "RNCViewPager";
</script>

<template>
  <component :is="_nativeView2" v-bind="{
  initialPage: initialPage,
  keyboardDismissMode: keyboardDismissMode,
  pageMargin: pageMargin
}" :ref="(node: unknown) => { nativeRef.current = hostInstance(node) ?? null; }" :style="[style, iosPageMargin ? {
  marginHorizontal: -iosPageMargin / 2
} : null]" :layoutDirection="deduceLayoutDirection(layoutDirection)" :onPageScroll="lazy ? onPageScroll : _onPageScroll" @page-scroll-state-changed="onPageScrollStateChanged" :onPageSelected="lazy ? onPageSelected : _onPageSelected" @move-should-set-responder-capture="onMoveShouldSetResponderCapture">
    <DrawNode :value="childrenWithOverriddenStyle(children, iosPageMargin)" />
  </component>
</template>
