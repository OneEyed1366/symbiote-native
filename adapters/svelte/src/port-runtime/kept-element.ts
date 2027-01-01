// The component of a kept class: the class draws data, `KeptView` draws that data
import type { Component } from 'svelte';
import KeptView from './kept-view.svelte';
import { mergeProps } from './merge-props';
import { copyStatics } from '@symbiote-native/engine/port-runtime';
import type { IDrawing } from '@symbiote-native/engine/port-runtime';

export function keptElement<TKept extends new (props: never) => IDrawing>(
  Kept: TKept,
  readsChildren?: boolean,
): Component<ConstructorParameters<TKept>[0] & { ref?: unknown }> &
  Omit<TKept, 'prototype'>;
export function keptElement(
  Kept: new (props: object) => IDrawing,
  readsChildren = false,
): Component<object> {
  const component: Component<object> = (internals, props) =>
    KeptView(internals, mergeProps(props, { Kept, readsChildren }));
  if (readsChildren) Object.assign(component, { readsChildrenAsData: true });
  return copyStatics(component, Kept);
}
