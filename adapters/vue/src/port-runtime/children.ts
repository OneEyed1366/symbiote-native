// `Children` and `cloneElement` of React, over the elements a slot hands out
import {
  Comment,
  Fragment,
  Text,
  camelize,
  cloneVNode,
  customRef,
  isVNode,
} from '@vue/runtime-core';
import type { VNode, VNodeArrayChildren } from '@vue/runtime-core';
import { childKeyPath, mappedChildKey } from '@symbiote-native/engine/port-runtime';

// React reads `element.props`, so unlike a VNode's they are never null
export type IElement = VNode & { props: NonNullable<VNode['props']> };

const objectRefs = new WeakMap<object, { value: unknown }>();

const AS_WRITTEN = /^(aria|data)-/;
const TEXT_CHILDREN = 8;
const ARRAY_CHILDREN = 16;
const SLOTS_CHILDREN = 32;
const CHILDREN_FLAGS = TEXT_CHILDREN | ARRAY_CHILDREN | SLOTS_CHILDREN;

// Child shapes stay together so cloning props and refs remains readable
function replaceChildren(clone: VNode, children: VNodeArrayChildren): void {
  const next = children.length === 1 ? children[0] : children;
  const baseFlags = clone.shapeFlag & ~CHILDREN_FLAGS;
  if (typeof next === 'string') {
    clone.children = next;
    clone.shapeFlag = baseFlags | TEXT_CHILDREN;
  } else if (next === null || next === undefined || next === false) {
    clone.children = null;
    clone.shapeFlag = baseFlags;
  } else if (Array.isArray(next)) {
    clone.children = next;
    clone.shapeFlag = baseFlags | ARRAY_CHILDREN;
  } else if (typeof next === 'function') {
    clone.children = { default: next };
    clone.shapeFlag = baseFlags | SLOTS_CHILDREN;
  } else {
    clone.children = [next];
    clone.shapeFlag = baseFlags | ARRAY_CHILDREN;
  }
}

// Ref adaptation stays separate from child and prop cloning
function vueObjectRef(extra: Record<string, unknown> | undefined) {
  const ref = extra?.ref;
  if (!ref || typeof ref !== 'object' || !('current' in ref)) return extra;
  let bridge = objectRefs.get(ref);
  if (!bridge) {
    bridge = customRef(() => ({
      get: () => Reflect.get(ref, 'current'),
      set: value => {
        Reflect.set(ref, 'current', value);
      },
    }));
    objectRefs.set(ref, bridge);
  }
  return { ...extra, ref: bridge };
}

// A template may write `stop-color` where the code reads `stopColor`
export function cloneElement(
  element: VNode,
  extra?: Record<string, unknown>,
  ...extraChildren: VNodeArrayChildren
): IElement {
  const adjusted = vueObjectRef(extra);
  const clone = cloneVNode(element, adjusted);
  if (extraChildren.length > 0) replaceChildren(clone, extraChildren);
  const props: IElement['props'] = {};
  for (const [key, value] of Object.entries(clone.props ?? {})) {
    props[AS_WRITTEN.test(key) ? key : camelize(key)] = value;
  }
  if (adjusted !== extra && extra) Reflect.set(props, 'ref', extra.ref);
  const children = clone.children;
  if (children !== null && children !== undefined) {
    const isSlots =
      typeof children === 'object' &&
      !Array.isArray(children) &&
      !isVNode(children);
    props.children = isSlots ? Reflect.get(children, 'default') : children;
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

const ONLY_CHILD_ERROR =
  'React.Children.only expected to receive a single React element child.';

const isSingleElement = (value: unknown): value is VNode =>
  isValidElement(value) && value.type !== Text && value.type !== Fragment;

function onlyElement(children: unknown): IElement {
  if (typeof children === 'function') {
    const raw: unknown = children();
    if (!Array.isArray(raw)) return onlyElement(raw);
    const visible = raw.filter(
      item => !(isVNode(item) && item.type === Comment),
    );
    if (visible.length === 1 && isSingleElement(visible[0]))
      return cloneElement(visible[0]);
    throw new Error(ONLY_CHILD_ERROR);
  }
  if (!isSingleElement(children)) throw new Error(ONLY_CHILD_ERROR);
  return cloneElement(children);
}

export const Children = {
  map: mapChildren,
  forEach: (
    children: unknown,
    read: (child: IElement, index: number) => void,
  ): void => elementsOf(children, child => cloneElement(child)).forEach(read),
  count: (children: unknown): number =>
    elementsOf(children, child => child).length,
  only: onlyElement,
  toArray: (children: unknown) =>
    elementsOf(children, (child, key) => cloneElement(child, { key })),
};
