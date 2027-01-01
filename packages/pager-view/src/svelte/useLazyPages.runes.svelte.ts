import { Children } from '@symbiote-native/engine/port-runtime';
import { createSetter } from '@symbiote-native/engine/port-runtime';
import { drawData } from '@symbiote-native/engine/port-runtime';
import { isValidElement } from '@symbiote-native/engine/port-runtime';
import { runEffect } from '@symbiote-native/svelte/port-runtime';
import type { Snippet } from 'svelte';
type LazyPagesOptions = {
  lazy: boolean;
  preloadDistance: number;
  initialPage: number;
  children: Snippet | undefined;
  renderPlaceholder?: (index: number) => Snippet | undefined;
};
const pageKey = (child: unknown) =>
  String(isValidElement(child) ? child.key : undefined);
export function useLazyPages(_options: { readonly current: LazyPagesOptions }) {
  let current = $state.raw(_options.current.initialPage);
  const setCurrent = createSetter(
    () => current,
    _next => {
      current = _next;
    },
  );
  let mountedKeys = $state.raw<ReadonlySet<string>>((() => new Set())());
  const setMountedKeys = createSetter(
    () => mountedKeys,
    _next2 => {
      mountedKeys = _next2;
    },
  );
  const pages = $derived.by(() =>
    _options.current.lazy ? Children.toArray(_options.current.children) : [],
  );
  const keys = $derived.by(() => pages.map(pageKey));
  const distance = $derived.by(
    () => Math.max(_options.current.preloadDistance, 0) + 1,
  );
  const mountNear = (mounted: ReadonlySet<string>, position: number) => {
    const next = new Set(
      keys.filter(
        (key, index) =>
          mounted.has(key) || Math.abs(index - position) < distance,
      ),
    );
    const unchanged =
      next.size === mounted.size && [...mounted].every(key => next.has(key));
    return unchanged ? mounted : next;
  };
  runEffect(() => {
    if (_options.current.lazy) {
      const next = mountNear(mountedKeys, current);
      if (next !== mountedKeys) {
        setMountedKeys(next);
      }
    }
  }, [
    () => _options.current.lazy,
    () => keys,
    () => distance,
    () => mountedKeys,
    () => current,
    () => setMountedKeys,
  ]);
  return {
    get current() {
      return {
        children: _options.current.lazy
          ? pages.map((page, index) =>
              mountedKeys.has(pageKey(page))
                ? page
                : drawData({
                    type: 'view',
                    props: {
                      key: pageKey(page),
                    },
                    children: _options.current.renderPlaceholder?.(index),
                  }),
            )
          : _options.current.children,
        setCurrent: _options.current.lazy ? setCurrent : undefined,
        onScroll: (position: number, offset: number, isDragging: boolean) => {
          if (_options.current.lazy && isDragging) {
            setMountedKeys(mounted => mountNear(mounted, position + offset));
          }
        },
        onSelect: (index: number) => {
          if (_options.current.lazy) {
            setCurrent(index);
          }
        },
      };
    },
  };
}
