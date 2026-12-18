// Context registry helpers so a Svelte component reads headless children as data
import { onMount } from 'svelte';
import {
  ChildToken,
  currentChildRegistry,
  openChildRegistry,
} from './child-token';
import type { IChildRegistry } from './child-token';

type IChildReader = {
  <TProps extends object = Record<string, unknown>>(): { props: TProps }[];
};

export function openRegistry(): IChildRegistry {
  let items = $state<ChildToken[]>([]);
  const registry: IChildRegistry = {
    get items() {
      return items;
    },
    register(token) {
      items = [...items, token];
      return () => {
        items = items.filter(each => each !== token);
      };
    },
  };
  openChildRegistry(registry);
  return registry;
}

export function childElements(): IChildReader;
export function childElements(): () => { props: object }[] {
  const registry = openRegistry();
  return () => [...registry.items];
}

export function asChild(props: object, requiresReader = false): void {
  const registry = currentChildRegistry();
  if (!registry && requiresReader) throw null;
  if (!registry) return;
  onMount(() => registry.register(new ChildToken(props)));
}
