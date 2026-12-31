import { deduceLayoutDirection as resolveLayoutDirection } from '../core/utils';
import type { Snippet } from 'svelte';
import _PagerView from './PagerView.svelte';
import type React from 'react';
import { I18nManager } from '@symbiote-native/svelte';
import { type NativeProps as _NativePropsCodegen } from '../core/PagerViewNativeComponent';
type NativeProps = {
  [
    Key in keyof _NativePropsCodegen
  ]: _NativePropsCodegen[Key] extends infer Handler
    ? Handler extends (event: infer Event, ...rest: infer Rest) => infer Result
      ? Event extends import('react-native').NativeSyntheticEvent<infer Payload>
        ? (
            event: import('@symbiote-native/svelte').INativeSyntheticEvent<Payload>,
            ...rest: Rest
          ) => Result
        : Handler
      : Handler
    : never;
};
export type SetPageOptions = {
  animation?: 'scroll' | 'direct';
};
export type PagerViewMethods = {
  setPage: (selectedPage: number, options?: SetPageOptions) => void;
  setPageWithoutAnimation: (selectedPage: number) => void;
  setScrollEnabled: (scrollEnabled: boolean) => void;
  pagerView: import('@symbiote-native/svelte').IHostInstance;
};
export type PagerViewRef = import('@symbiote-native/svelte').IHostInstance &
  PagerViewMethods;
type LazyProps = {
  lazy?: boolean;
  lazyPreloadDistance?: number;
  renderLazyPlaceholder?: (index: number) => Snippet | undefined;
};
export type PagerViewProps = Omit<NativeProps, 'layoutDirection'> &
  LazyProps & {
    layoutDirection?: 'ltr' | 'rtl' | 'locale';
    ref?: React.Ref<PagerViewRef>;
  };
type NativeInstance = import('@symbiote-native/svelte').IHostInstance;
export function bindCommand<Args extends unknown[]>(
  ref: React.RefObject<NativeInstance | null>,
  command: (view: NativeInstance, ...args: Args) => void,
) {
  return (...args: Args) => {
    if (ref.current) {
      command(ref.current, ...args);
    }
  };
}
export function deduceLayoutDirection(layoutDirection: PagerViewProps['layoutDirection']) {
  return resolveLayoutDirection(layoutDirection, I18nManager.isRTL);
}
export type PagerView = PagerViewRef;
export const PagerView = _PagerView;
