import { join } from 'node:path';
import '../../slow-compile.fixture';
import { defineComponent, nextTick } from '@vue/runtime-core';
import type { ComputedRef } from '@vue/runtime-core';
import { describe, expect, it } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { typecheckPort } from '../../oracle/typecheck';
import { PORT_TARGET } from '../port-package';
import { portSource, statusOf } from '../rules-harness';

const SOURCE = `
import { useCallback, useRef, useSyncExternalStore } from 'react';
export function useInstance(): string;
export function useInstance(id: string): string;
export function useInstance(id?: string): string {
  const ref = useRef<string>(undefined);
  if (id == null) return 'default';
  if (!ref.current) ref.current = id;
  return ref.current;
}
export function createValueHook<T>(read: (key: string) => T) {
  return (key: string, listen: (changed: (key: string) => void) => () => void): [T] => {
    const value = useSyncExternalStore(
      useCallback((notify: () => void) => listen(k => { if (k === key) notify(); }), [key, listen]),
      useCallback(() => read(key), [key]),
      useCallback(() => read(key), [key])
    );
    return [value];
  };
}`;

it('keeps the key type of an inline listener passed to a Svelte hook', () => {
  const port = portSource(
    'external-store/listener',
    {
      'index.ts': `import { useRef, useState } from 'react';
      function useListener(listener: (key: string) => void): void {
        const saved = useRef(listener);
        saved.current = listener;
      }
      export function useKeys(): string[] {
        const [keys, setKeys] = useState<string[]>([]);
        useListener(key => setKeys(old => [...old, key.toUpperCase()]));
        return keys;
      }`,
    },
    PORT_TARGET.svelte,
  );
  expect(statusOf(port, 'useKeys')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
});

const targets = Object.values(PORT_TARGET).filter(
  target => target !== PORT_TARGET.react,
);

describe.each(targets)('store hooks in %s', target => {
  it('preserves overloads and generic snapshot types', () => {
    const port = portSource(
      `external-store/${target}`,
      { 'index.ts': SOURCE },
      target,
    );
    expect(statusOf(port, 'useInstance')).toBe('ported');
    expect(statusOf(port, 'createValueHook')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  });
});

it('catches writes before subscription, filters by key and unsubscribes', async () => {
  const port = portSource('external-store/run', { 'index.ts': SOURCE });
  expect(statusOf(port, 'createValueHook')).toBe('ported');
  const listeners = new Set<(key: string) => void>();
  const listen = (listener: (key: string) => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const hooks: {
    useInstance: (key?: string) => ComputedRef<string>;
    createValueHook: (
      read: () => number,
    ) => (key: string, subscribe: typeof listen) => ComputedRef<[number]>;
  } = await import(/* @vite-ignore */ join(port.outDir, 'index.ts'));
  let count = 1;
  const useCount = hooks.createValueHook(() => count);
  let result: ComputedRef<[number]> | undefined;
  const app = defineComponent({
    setup() {
      expect(hooks.useInstance().value).toBe('default');
      result = useCount(hooks.useInstance('x').value, listen);
      expect(result.value).toEqual([1]);
      count = 2;
      return () => null;
    },
  });
  installRecordingFabric();
  mount(101, app);
  try {
    await nextTick();
    expect(result?.value).toEqual([2]);
    count = 3;
    listeners.forEach(listener => listener('y'));
    expect(result?.value).toEqual([2]);
    listeners.forEach(listener => listener('x'));
    expect(result?.value).toEqual([3]);
  } finally {
    unmount(101);
  }
  expect(listeners.size).toBe(0);
});
