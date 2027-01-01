// `Children` and `cloneElement` of React, over the elements a slot hands out
import {
  Comment,
  Fragment,
  camelize,
  cloneVNode,
  isVNode,
} from '@vue/runtime-core';
import type { VNode } from '@vue/runtime-core';
import { childKeyPath, mappedChildKey } from '@symbiote-native/engine/port-runtime';

// React reads `element.props`, so unlike a VNode's they are never null
export type IElement = VNode & { props: NonNullable<VNode['props']> };

const AS_WRITTEN = /^(aria|data)-/;

// A template may write `stop-color` where the code reads `stopColor`
export function cloneElement(
  element: VNode,
  extra?: Record<string, unknown>,
): IElement {
  const clone = cloneVNode(element, extra);
  const props: IElement['props'] = {};
  for (const [key, value] of Object.entries(clone.props ?? {})) {
    props[AS_WRITTEN.test(key) ? key : camelize(key)] = value;
  }
  return Object.assign(clone, { props });
}

// A comment is what a slot holds for nothing, so no element
export const isValidElement = (value: unknown): value is IElement =>
  isVNode(value) && value.type !== Comment;

// A slot is a function, and a `v-for` or a `<template>` wraps its elements in a fragment
function elementsOf<T>(
  children: unknown,
  visit: (child: IElement, key: string) => T,
  path = '',
): T[] {
  if (typeof children === 'function')
    return elementsOf(children(), visit, path);
  if (Array.isArray(children)) {
    return children.flatMap((child, index) => {
      const key = isValidElement(child) ? child.key : null;
      return elementsOf(child, visit, childKeyPath(key, index, path));
    });
  }
  if (!isValidElement(children)) return [];
  const key = path || childKeyPath(children.key, 0, '');
  if (children.type === Fragment)
    return elementsOf(children.children, visit, key);
  return [visit(children, key)];
}

function mapChildren<T>(
  children: unknown,
  read: (child: IElement, index: number) => T,
): T[];
function mapChildren(
  children: unknown,
  read: (child: IElement, index: number) => unknown,
) {
  let index = 0;
  return elementsOf(children, (child, path) => {
    const mapped = read(cloneElement(child), index++);
    if (!isValidElement(mapped)) return mapped;
    return cloneVNode(mapped, {
      key: mappedChildKey(path, child.key, mapped.key),
    });
  });
}

export const Children = {
  map: mapChildren,
  forEach: (
    children: unknown,
    read: (child: IElement, index: number) => void,
  ): void => elementsOf(children, child => cloneElement(child)).forEach(read),
  count: (children: unknown): number =>
    elementsOf(children, child => child).length,
  toArray: (children: unknown) =>
    elementsOf(children, (child, key) => cloneElement(child, { key })),
};
