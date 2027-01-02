import { Children } from '@symbiote-native/vue/port-runtime';
import { createSetter } from '@symbiote-native/engine/port-runtime';
import { isValidElement } from '@symbiote-native/vue/port-runtime';
import { runEffect } from '@symbiote-native/vue/port-runtime';
import { computed, h, shallowRef } from '@vue/runtime-core';
import type { ComputedRef, VNodeChild } from '@vue/runtime-core';
type LazyPagesOptions = {
  lazy: boolean;
  preloadDistance: number;
  initialPage: number;
  children: VNodeChild;
  renderPlaceholder?: (index: number) => VNodeChild;
};
const pageKey = (child: VNodeChild) =>
  String(isValidElement(child) ? child.key : undefined);
export function useLazyPages(_options: ComputedRef<LazyPagesOptions>) {
  const current = shallowRef(_options.value.initialPage);
  const setCurrent = createSetter(
    () => current.value,
    _next => {
      current.value = _next;
    },
  );
  const mountedKeys = shallowRef<ReadonlySet<string>>((() => new Set())());
  const setMountedKeys = createSetter(
    () => mountedKeys.value,
    _next2 => {
      mountedKeys.value = _next2;
    },
  );
  const pages = computed(() =>
    _options.value.lazy ? Children.toArray(_options.value.children) : [],
  );
  const keys = computed(() => pages.value.map(pageKey));
  const distance = computed(
    () => Math.max(_options.value.preloadDistance, 0) + 1,
  );
  const mountNear = (mounted: ReadonlySet<string>, position: number) => {
    const next = new Set(
      keys.value.filter(
        (key, index) =>
          mounted.has(key) || Math.abs(index - position) < distance.value,
      ),
    );
    const unchanged =
      next.size === mounted.size && [...mounted].every(key => next.has(key));
    return unchanged ? mounted : next;
  };
  runEffect(() => {
    if (_options.value.lazy) {
      const next = mountNear(mountedKeys.value, current.value);
      if (next !== mountedKeys.value) {
        setMountedKeys(next);
      }
    }
  }, [
    () => _options.value.lazy,
    () => keys.value,
    () => distance.value,
    () => mountedKeys.value,
    () => current.value,
    () => setMountedKeys,
  ]);
  return computed(() => ({
    children: _options.value.lazy
      ? pages.value.map((page, index) =>
          mountedKeys.value.has(pageKey(page))
            ? page
            : h(
                'view',
                {
                  key: pageKey(page),
                },
                [_options.value.renderPlaceholder?.(index)],
              ),
        )
      : _options.value.children,
    setCurrent: _options.value.lazy ? setCurrent : undefined,
    onScroll: (position: number, offset: number, isDragging: boolean) => {
      if (_options.value.lazy && isDragging) {
        setMountedKeys(mounted => mountNear(mounted, position + offset));
      }
    },
    onSelect: (index: number) => {
      if (_options.value.lazy) {
        setCurrent(index);
      }
    },
  }));
}
