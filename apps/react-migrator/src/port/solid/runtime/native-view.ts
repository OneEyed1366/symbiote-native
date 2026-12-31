// A native view by its Fabric name: copied next to every port that renders one
// A string tag in Solid JSX compiles to a component call and throws, so the view is built by hand
import { createRenderEffect, onCleanup, splitProps } from 'solid-js';
import { isSymbioteNode, whenCommitted } from '@symbiote-native/engine';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { createElement, insert, spread } from '@symbiote-native/solid/renderer';
import { DrawNode } from './draw-node';

type IScrollHostTag = 'scroll-view' | 'horizontal-scroll-view';
const SCROLL_HOST_TAGS: readonly IScrollHostTag[] = [
  'scroll-view',
  'horizontal-scroll-view',
];

export type INativeViewProps = {
  view:
    | string
    | ((...args: never[]) => unknown)
    | (new (...args: never[]) => unknown)
    | object
    | null
    | undefined;
  children?: unknown;
  refreshControl?: unknown;
  [prop: string]: unknown;
};

// До первого commit команда из `ref` не найдёт нативный узел
export function NativeView(props: INativeViewProps): JSX.Element {
  const [local, rest] = splitProps(props, [
    'view',
    'ref',
    'refreshControl',
    'children',
  ]);
  if (typeof local.view !== 'string') {
    return typeof local.view === 'function'
      ? Reflect.apply(local.view, undefined, [])
      : null;
  }
  const element = createElement(local.view);
  spread(element, rest, false);
  const draw = DrawNode(() =>
    SCROLL_HOST_TAGS.some(tag => tag === local.view)
      ? [local.refreshControl, local.children]
      : local.children,
  );
  insert(element, draw);
  if (!isSymbioteNode(element))
    throw new Error(`NativeView: <${local.view}> did not build a host node`);
  createRenderEffect(() => {
    const ref = local.ref;
    if (typeof ref !== 'function') return;
    let release: unknown;
    const cancel = whenCommitted(element, () => {
      release = ref(element);
    });
    onCleanup(() => {
      cancel();
      if (typeof release === 'function') release();
    });
  });
  return element;
}
