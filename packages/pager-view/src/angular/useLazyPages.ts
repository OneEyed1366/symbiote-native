import { Children } from '@symbiote-native/engine/port-runtime';
import { createState } from '@symbiote-native/angular/port-runtime';
import { drawData } from '@symbiote-native/engine/port-runtime';
import { isValidElement } from '@symbiote-native/engine/port-runtime';
import { runEffect } from '@symbiote-native/angular/port-runtime';
import { TemplateRef, computed } from '@angular/core';
import type { Signal } from '@angular/core';
type LazyPagesOptions = {
  lazy: boolean;
  preloadDistance: number;
  initialPage: number;
  children:
    | TemplateRef<unknown>
    | {
        type: string | object;
        props: object;
        children?: unknown;
      }
    | (
        | TemplateRef<unknown>
        | {
            type: string | object;
            props: object;
            children?: unknown;
          }
      )[]
    | undefined;
  renderPlaceholder?: (index: number) =>
    | TemplateRef<unknown>
    | {
        type: string | object;
        props: object;
        children?: unknown;
      }
    | (
        | TemplateRef<unknown>
        | {
            type: string | object;
            props: object;
            children?: unknown;
          }
      )[]
    | undefined;
};
const pageKey = (child: unknown) =>
  String(isValidElement(child) ? child.key : undefined);
export function injectLazyPages(_options: Signal<LazyPagesOptions>) {
  const [current, setCurrent] = createState(_options().initialPage);
  const [mountedKeys, setMountedKeys] = createState<ReadonlySet<string>>(
    (() => new Set())(),
  );
  const pages = computed(() =>
    _options().lazy ? Children.toArray(_options().children) : [],
  );
  const keys = computed(() => pages().map(pageKey));
  const distance = computed(() => Math.max(_options().preloadDistance, 0) + 1);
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
  return computed(() => ({
    children: _options().lazy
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
