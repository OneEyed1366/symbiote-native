import { Component, type ComponentClass } from 'react';
import {
  getNativeTag,
  isSymbioteNode,
  type IHostInstance,
} from '@symbiote-native/engine';
import reconciler from './host-config';

export type { IHostInstance };
export { hostInstance } from '@symbiote-native/engine';

// Ссылка на класс остаётся прежней при замене первого дочернего узла
export function findNodeHandle<P = unknown, S = unknown>(
  componentOrHandle:
    | Component<unknown, unknown>
    | ComponentClass<P, S>
    | IHostInstance
    | number
    | null
    | undefined,
): number | null {
  if (componentOrHandle == null) return null;
  if (typeof componentOrHandle === 'number') return componentOrHandle;
  const host =
    componentOrHandle instanceof Component
      ? reconciler.findHostInstance(componentOrHandle)
      : componentOrHandle;
  if (!isSymbioteNode(host)) return null;
  return getNativeTag(host) ?? null;
}
