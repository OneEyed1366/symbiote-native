import { createMemo, getOwner, runWithOwner } from 'solid-js';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';
import { isSymbioteNode } from '@symbiote-native/engine';
import { CHILD_ITEMS } from '@symbiote-native/engine/port-runtime';
import { drawContent } from './kept-element';

function isContent(value: unknown): value is JSX.Element {
  if (Array.isArray(value)) return value.every(isContent);
  if (typeof value === 'object') return value === null || isSymbioteNode(value);
  return typeof value !== 'symbol' && typeof value !== 'bigint';
}

// Чтение `Children` не должно создавать узлы, пока Solid не запросит отрисовку
export function DrawNode(read: () => unknown) {
  const data = createMemo(read);
  const owner = getOwner();
  let content: (() => unknown) | undefined;
  const render = () => {
    content ??= runWithOwner(owner, () => drawContent(data));
    const value = content?.();
    return isContent(value) ? value : null;
  };
  return Object.defineProperty(render, CHILD_ITEMS, { get: data });
}
