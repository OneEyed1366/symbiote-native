// What a ported component does with the inputs Angular hands it, shared by both of its bases
import {
  inject,
  InjectionToken,
  type Signal,
  type SimpleChanges,
} from '@angular/core';

// What a component that reads its children as data asks each of them for: the props it was given
export abstract class PortedChild {
  static readonly reader = new InjectionToken<boolean>('child reader');

  static requireReader(): void {
    if (!inject(PortedChild.reader, { optional: true, skipSelf: true }))
      throw null;
  }

  abstract readonly childProps: Signal<object>;
}

// The registered children as React's elements, of which the reader names the props it expects
export function childElements<TProps extends object = Record<string, unknown>>(
  registered: readonly PortedChild[],
): { type: object; props: TProps }[];
export function childElements(
  registered: readonly PortedChild[],
): { type: object; props: object }[] {
  return registered.map(child => ({
    type: child.constructor,
    props: child.childProps(),
  }));
}

// Angular checks a required input in a template only, so a dynamic creation fails here, on use
export function requiredInput<TValue>(
  value: TValue | undefined,
  name: string,
): TValue {
  if (value === undefined)
    throw new Error(`the required input \`${name}\` was not set`);
  return value;
}

import {
  RAW_TEXT_COMPONENT,
  VOID_COMPONENT,
  childrenOf,
  isAnchor,
  isSymbioteNode,
} from '@symbiote-native/engine';
import type { ISymbioteNode } from '@symbiote-native/engine';

function isProjectedElement(node: ISymbioteNode): boolean {
  return (
    node.component !== VOID_COMPONENT && node.component !== RAW_TEXT_COMPONENT
  );
}

export function collectProjectedNodes(root: unknown): ISymbioteNode[] {
  if (!isSymbioteNode(root)) return [];
  const found: ISymbioteNode[] = [];
  for (const child of childrenOf(root)) {
    if (isAnchor(child)) found.push(...collectProjectedNodes(child));
    else if (isProjectedElement(child)) found.push(child);
  }
  return found;
}

// A ref is a function or a `{ current }` box: boxes clear on detach, callbacks never get `null`
export function handOver<TValue>(
  ref: ((value: TValue) => void) | { current: TValue | null },
  value: TValue | null,
): void {
  if (typeof ref === 'function') {
    if (value !== null) ref(value);
  } else {
    ref.current = value;
  }
}

export function withChanges<TProps extends object>(
  current: Partial<TProps>,
  changes: SimpleChanges,
): Partial<TProps> {
  // `forwardedProps` is read by the component itself, so it is no prop of the view
  const changed = Object.entries(changes)
    .filter(([name]) => name !== 'forwardedProps')
    .map(([name, change]) => [name, change.currentValue]);
  return { ...current, ...Object.fromEntries(changed) };
}
