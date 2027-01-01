// What a markup line names to draw an element a prop or a render prop holds
import type { Snippet } from 'svelte';
import { CHILD_ITEMS } from '@symbiote-native/engine/port-runtime';
import DrawnValue from './drawn-value.svelte';

export function pageSnippet(snippet: Snippet, read: () => unknown): Snippet {
  return Object.defineProperty(snippet, CHILD_ITEMS, {
    get: read,
    configurable: true,
  });
}

export const DrawNode = DrawnValue;
