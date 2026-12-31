// Mounts a React hook in a bare component and keeps what each render got from it
// Shared by the scenarios of every package whose hooks run on upstream under React
import { createElement, type ReactElement } from 'react';
import { mount, unmount } from '@symbiote-native/react';
import type { IMountedHook, IMountHook } from './mounted-hook.fixture';

// What a scenario of every target imports as `mount-target.fixture`
export const mountTarget: IMountHook = hook => mountReactHook(9_964, hook);

export function mountReactHook(
  rootTag: number,
  hook: () => unknown,
): IMountedHook {
  const results: unknown[] = [];
  function Probe(): ReactElement {
    results.push(hook());
    return createElement('view');
  }
  mount(rootTag, createElement(Probe));
  return {
    first: results[0],
    read: () => results[results.length - 1],
    unmount: () => unmount(rootTag),
  };
}
