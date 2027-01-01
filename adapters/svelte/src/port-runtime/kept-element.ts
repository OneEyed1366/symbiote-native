// The component of a kept class: the class draws data, `KeptView` draws that data
import type { Component } from 'svelte';
import KeptView from './kept-view.svelte';
import { mergeProps } from './merge-props';
import type { IDrawing } from '@symbiote-native/engine/port-runtime';

export function keptElement<TProps extends object>(
  Kept: new (props: TProps) => IDrawing,
): Component<TProps>;
export function keptElement(
  Kept: new (props: object) => IDrawing,
): Component<object> {
  return (internals, props) => KeptView(internals, mergeProps(props, { Kept }));
}
