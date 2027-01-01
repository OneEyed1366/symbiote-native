// Context registry so a Svelte child with no view hands its props to a reading parent
import { getContext, setContext } from 'svelte';
import type { Snippet } from 'svelte';
import { CHILD_ITEMS } from '@symbiote-native/engine/port-runtime';
import type { ChildToken } from '@symbiote-native/engine/port-runtime';

export { ChildToken, isToken } from '@symbiote-native/engine/port-runtime';

const REGISTRY_KEY = Symbol('symbiote-child-registry');

export type IChildRegistry = {
  readonly items: readonly ChildToken[];
  register(token: ChildToken): () => void;
};

export class ChildHandle {
  constructor(
    readonly snippet: Snippet,
    private readonly registry: IChildRegistry,
  ) {}

  get [CHILD_ITEMS](): readonly ChildToken[] {
    return this.registry.items;
  }
}

export const isChildHandle = (value: unknown): value is ChildHandle =>
  value instanceof ChildHandle;

export const openChildRegistry = (registry: IChildRegistry): void => {
  setContext(REGISTRY_KEY, registry);
};

export const currentChildRegistry = (): IChildRegistry | undefined =>
  getContext<IChildRegistry | undefined>(REGISTRY_KEY);
