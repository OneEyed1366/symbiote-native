<script lang="ts">
import { hostProps } from '@symbiote-native/svelte/native-view-bridge';
import { DrawNode } from '@symbiote-native/svelte/port-runtime';
import { mountHandle } from '@symbiote-native/svelte/port-runtime';
import { Keyboard } from '@symbiote-native/svelte';
import { Commands as PagerViewNativeCommands } from '../core/PagerViewNativeComponent';
import '../core/PagerViewNativeComponent';
import { Platform } from '@symbiote-native/svelte';
import { childrenWithOverriddenStyle } from './utils';
import { useLazyPages } from './useLazyPages.runes.svelte';
import { bindCommand, deduceLayoutDirection } from './PagerView';
import type { OnPageScrollEventData } from '../core/PagerViewNativeComponent';
import type { OnPageScrollStateChangedEventData } from '../core/PagerViewNativeComponent';
import type { OnPageSelectedEventData } from '../core/PagerViewNativeComponent';
import type { PagerViewProps, SetPageOptions } from './PagerView';

let {
  lazy = false,
  lazyPreloadDistance = 1,
  renderLazyPlaceholder,
  children: _children,
  ...props
}: PagerViewProps & {
  children?: import("svelte").Snippet;
} = $props();
const nativeRef: {
  current: import("@symbiote-native/svelte").IHostInstance | null;
} = {
  current: null
};
const isScrolling = {
  current: false
};
const _useLazyPages = useLazyPages({
  get current() {
    return {
      lazy,
      preloadDistance: lazyPreloadDistance,
      initialPage: props.initialPage ?? 0,
      children: _children,
      renderPlaceholder: renderLazyPlaceholder
    };
  }
});
const _readHandle = mountHandle(() => {
  const _setCurrent = _useLazyPages.current.setCurrent;
  const instance = nativeRef.current;
  if (!instance) {
    return null;
  }
  const setPage = bindCommand(nativeRef, PagerViewNativeCommands.setPage);
  return Object.assign(instance, {
    setPage: (selectedPage: number, options?: SetPageOptions) => {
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
}, [() => _useLazyPages.current.setCurrent]);
const _measure = $derived.by(() => _readHandle("measure"));
const _measureInWindow = $derived.by(() => _readHandle("measureInWindow"));
const _measureLayout = $derived.by(() => _readHandle("measureLayout"));
const _setNativeProps = $derived.by(() => _readHandle("setNativeProps"));
const _focus = $derived.by(() => _readHandle("focus"));
const _blur = $derived.by(() => _readHandle("blur"));
const _setPage = $derived.by(() => _readHandle("setPage"));
const _setPageWithoutAnimation = $derived.by(() => _readHandle("setPageWithoutAnimation"));
const _setScrollEnabled = $derived.by(() => _readHandle("setScrollEnabled"));
const _pagerView = $derived.by(() => _readHandle("pagerView"));
export { _measure as measure };
export { _measureInWindow as measureInWindow };
export { _measureLayout as measureLayout };
export { _setNativeProps as setNativeProps };
export { _focus as focus };
export { _blur as blur };
export { _setPage as setPage };
export { _setPageWithoutAnimation as setPageWithoutAnimation };
export { _setScrollEnabled as setScrollEnabled };
export { _pagerView as pagerView };
const onPageScroll = (e: import("@symbiote-native/svelte").INativeSyntheticEvent<OnPageScrollEventData>) => {
  props.onPageScroll?.(e);
  _useLazyPages.current.onScroll(e.nativeEvent.position, e.nativeEvent.offset, isScrolling.current);
};
const onPageScrollStateChanged = (e: import("@symbiote-native/svelte").INativeSyntheticEvent<OnPageScrollStateChangedEventData>) => {
  props.onPageScrollStateChanged?.(e);
  isScrolling.current = e.nativeEvent.pageScrollState === 'dragging';
  if (isScrolling.current && Platform.OS === 'android' && props.keyboardDismissMode === 'on-drag') {
    Keyboard.dismiss();
  }
};
const onPageSelected = (e: import("@symbiote-native/svelte").INativeSyntheticEvent<OnPageSelectedEventData>) => {
  props.onPageSelected?.(e);
  _useLazyPages.current.onSelect(e.nativeEvent.position);
};
const onMoveShouldSetResponderCapture = (e: Parameters<NonNullable<PagerViewProps["onMoveShouldSetResponderCapture"]>>[0]) => isScrolling.current || !!props.onMoveShouldSetResponderCapture?.(e);
const iosPageMargin = $derived.by(() => Platform.OS === 'ios' ? props.pageMargin ?? 0 : 0);
</script>

<svelte:element this={'RNCViewPager'} {@attach hostProps({
  ...props,
  style: [props.style, iosPageMargin ? {
    marginHorizontal: -iosPageMargin / 2
  } : null],
  layoutDirection: deduceLayoutDirection(props.layoutDirection),
  onPageScroll: lazy ? onPageScroll : props.onPageScroll,
  onPageScrollStateChanged: onPageScrollStateChanged,
  onPageSelected: lazy ? onPageSelected : props.onPageSelected,
  onMoveShouldSetResponderCapture: onMoveShouldSetResponderCapture
})} {@attach (node: import('@symbiote-native/svelte').IHostInstance) => { nativeRef.current = node; }}>
  <DrawNode value={childrenWithOverriddenStyle(_useLazyPages.current.children, iosPageMargin)} />
</svelte:element>
