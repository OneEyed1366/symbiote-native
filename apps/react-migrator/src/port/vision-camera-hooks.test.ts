import { join } from 'node:path';
import '../slow-compile.fixture';
import { defineComponent, nextTick, ref } from '@vue/runtime-core';
import type { ComputedRef } from '@vue/runtime-core';
import { describe, expect, it } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const TARGETS = Object.values(PORT_TARGET).filter(
  target => target !== PORT_TARGET.react,
);

const STABLE_CALLBACK_SOURCE = `
import { useCallback, useRef } from 'react';
export function useStableCallback<T>(callback: T): T {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;
  const stable = useCallback((...args: unknown[]): unknown => {
    const fn = callbackRef.current;
    if (typeof fn !== 'function') {
      throw new Error('not a function');
    }
    return fn(...args);
  }, []) as T;
  if (callback == null) return callback;
  return stable;
}`;

const EXTERNAL_STORE_HOOK_SOURCE = `
import { useCallback, useRef, useSyncExternalStore } from 'react';
export interface IStore {
  current: number;
  subscribe(onChanged: (next: number) => void): () => void;
}
export function useStoreValue(store: IStore | undefined): number | undefined {
  const current = useRef(store?.current);
  current.current = store?.current;
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (store == null) return () => {};
      return store.subscribe((next) => {
        current.current = next;
        onStoreChange();
      });
    },
    [store],
  );
  const getSnapshot = useCallback(() => current.current, []);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}`;

const HOOK_FACTORIES_SOURCE = `
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
export function createPromiseHook<T>(
  createPromise: () => Promise<T>,
): () => T | undefined {
  let cached: T | undefined;
  const listeners = new Set<() => void>();
  createPromise().then((result) => {
    cached = result;
    for (const listener of Array.from(listeners)) listener();
    listeners.clear();
  });
  function subscribe(onStoreChange: () => void): () => void {
    if (cached != null) return () => {};
    listeners.add(onStoreChange);
    return () => {
      listeners.delete(onStoreChange);
    };
  }
  function getSnapshot(): T | undefined {
    return cached;
  }
  return () => {
    return useSyncExternalStore(subscribe, getSnapshot);
  };
}
export interface IPermissionState {
  status: 'unknown' | 'granted';
  hasPermission: boolean;
  request: () => Promise<boolean>;
}
export function createUsePermission(
  getStatus: () => 'unknown' | 'granted',
  requestStatus: () => Promise<boolean>,
  onActive: (cb: () => void) => () => void,
): () => IPermissionState {
  return (): IPermissionState => {
    const [status, setStatus] = useState<'unknown' | 'granted'>(getStatus);
    useEffect(() => {
      return onActive(() => setStatus(getStatus()));
    }, []);
    const request = useCallback(async () => {
      await requestStatus();
      const next = getStatus();
      setStatus(next);
      return next === 'granted';
    }, []);
    return {
      status,
      hasPermission: status === 'granted',
      request,
    };
  };
}`;

describe.each(TARGETS)('vision-camera hook patterns in %s', target => {
  it('supports useCallback wrapped in TSAsExpression', () => {
    const port = portSource(
      `vision-camera-hooks/stable/${target}`,
      { 'index.ts': STABLE_CALLBACK_SOURCE },
      target,
    );
    expect(statusOf(port, 'useStableCallback')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  });

  it('supports returned useSyncExternalStore inside a custom hook', () => {
    const port = portSource(
      `vision-camera-hooks/store/${target}`,
      { 'index.ts': EXTERNAL_STORE_HOOK_SOURCE },
      target,
    );
    expect(statusOf(port, 'useStoreValue')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  });

  it('supports hook factories returning hook closures', () => {
    const port = portSource(
      `vision-camera-hooks/factories/${target}`,
      { 'index.ts': HOOK_FACTORIES_SOURCE },
      target,
    );
    expect(statusOf(port, 'createPromiseHook')).toBe('ported');
    expect(statusOf(port, 'createUsePermission')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  });
});

it('runs returned useSyncExternalStore in Vue with updates and cleanup', async () => {
  const port = portSource('vision-camera-hooks/runtime-store', {
    'index.ts': EXTERNAL_STORE_HOOK_SOURCE,
  });
  expect(statusOf(port, 'useStoreValue')).toBe('ported');
  const mod: {
    useStoreValue: (store: {
      current: number;
      subscribe: (onChanged: (next: number) => void) => () => void;
    }) => ComputedRef<number | undefined>;
  } = await import(/* @vite-ignore */ join(port.outDir, 'index.ts'));
  const listeners = new Set<(next: number) => void>();
  const store = {
    current: 10,
    subscribe(onChanged: (next: number) => void) {
      listeners.add(onChanged);
      return () => {
        listeners.delete(onChanged);
      };
    },
  };
  let result: ComputedRef<number | undefined> | undefined;
  const app = defineComponent({
    setup() {
      const storeRef = ref(store);
      result = mod.useStoreValue(storeRef.value);
      expect(result.value).toBe(10);
      return () => null;
    },
  });
  installRecordingFabric();
  mount(201, app);
  try {
    await nextTick();
    expect(listeners.size).toBe(1);
    store.current = 42;
    listeners.forEach(listener => listener(42));
    expect(result?.value).toBe(42);
  } finally {
    unmount(201);
  }
  expect(listeners.size).toBe(0);
});
