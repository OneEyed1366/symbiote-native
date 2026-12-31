// A native view by its Fabric name: copied next to every port that renders one
// A string tag in Solid JSX compiles to a component call and throws, so the view is built by hand
import { createRenderEffect, onCleanup, splitProps } from 'solid-js';
import { isSymbioteNode, whenCommitted } from '@symbiote-native/engine';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { createElement, spread } from '@symbiote-native/solid/renderer';

export type INativeViewProps = {
  view: string;
  children?: JSX.Element;
  [prop: string]: unknown;
};

// До первого commit команда из `ref` не найдёт нативный узел
export function NativeView(props: INativeViewProps): JSX.Element {
  const [local, rest] = splitProps(props, ['view', 'ref']);
  const element = createElement(local.view);
  spread(element, rest, false);
  if (!isSymbioteNode(element))
    throw new Error(`NativeView: <${local.view}> did not build a host node`);
  createRenderEffect(() => {
    const ref = local.ref;
    if (typeof ref === 'function')
      onCleanup(whenCommitted(element, () => ref(element)));
  });
  return element;
}
