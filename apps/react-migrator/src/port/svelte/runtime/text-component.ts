import type { Component } from 'svelte';
import FactoryText from './factory-text.svelte';

type IContent = {
  ref: unknown;
  props: Record<string, unknown>;
  children: unknown[];
};

export function textComponent<P extends object>(
  setup: (props: P) => () => IContent,
): Component<P> {
  return (internals, props) =>
    FactoryText(internals, { render: setup(props), source: props });
}
