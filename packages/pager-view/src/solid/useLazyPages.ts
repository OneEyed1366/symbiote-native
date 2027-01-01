import { Children } from '@symbiote-native/engine/port-runtime';
import { DrawNode } from '@symbiote-native/solid/port-runtime';
import { drawData } from '@symbiote-native/engine/port-runtime';
import { isValidElement } from '@symbiote-native/engine/port-runtime';
import { runEffect } from '@symbiote-native/solid/port-runtime';
import { createMemo, createSignal } from 'solid-js';
import type { Accessor } from 'solid-js';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
type LazyPagesOptions = {
  lazy: boolean;
  preloadDistance: number;
  initialPage: number;
  children: JSX.Element;
  renderPlaceholder?: (index: number) => JSX.Element;
};
const pageKey = (child: unknown) =>
  String(isValidElement(child) ? child.key : undefined);
export function useLazyPages(_options: Accessor<LazyPagesOptions>) {
  const [current, setCurrent] = createSignal(_options().initialPage);
  const [mountedKeys, setMountedKeys] = createSignal<ReadonlySet<string>>(
    (() => new Set())(),
  );
  const pages = createMemo(() =>
    _options().lazy ? Children.toArray(_options().children) : [],
  );
  const keys = createMemo(() => pages().map(pageKey));
  const distance = createMemo(
    () => Math.max(_options().preloadDistance, 0) + 1,
  );
  const mountNear = (mounted: ReadonlySet<string>, position: number) => {
    const next = new Set(
      keys().filter(
        (key, index) =>
          mounted.has(key) || Math.abs(index - position) < distance(),
      ),
    );
    const unchanged =
      next.size === mounted.size && [...mounted].every(key => next.has(key));
    return unchanged ? mounted : next;
  };
  runEffect(() => {
    if (_options().lazy) {
      const next = mountNear(mountedKeys(), current());
      if (next !== mountedKeys()) {
        setMountedKeys(next);
      }
    }
  }, [
    () => _options().lazy,
    () => keys(),
    () => distance(),
    () => mountedKeys(),
    () => current(),
    () => setMountedKeys,
  ]);
  return createMemo(() => ({
    children: DrawNode(() =>
      _options().lazy
        ? pages().map((page, index) =>
            mountedKeys().has(pageKey(page))
              ? page
              : drawData({
                  type: 'view',
                  props: {
                    key: pageKey(page),
                  },
                  children: _options().renderPlaceholder?.(index),
                }),
          )
        : _options().children,
    ),
    setCurrent: _options().lazy ? setCurrent : undefined,
    onScroll: (position: number, offset: number, isDragging: boolean) => {
      if (_options().lazy && isDragging) {
        setMountedKeys(mounted => mountNear(mounted, position + offset));
      }
    },
    onSelect: (index: number) => {
      if (_options().lazy) {
        setCurrent(index);
      }
    },
  }));
}
