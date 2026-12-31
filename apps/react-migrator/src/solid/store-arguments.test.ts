import { join } from 'node:path';
import { createComponent, createSignal, type JSX } from 'solid-js';
import { expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/solid';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const source = {
  'factory.ts': `import { useCallback, useSyncExternalStore } from 'react';
    export interface Storage {
      getString(key: string): string | undefined;
      addOnValueChangedListener(fn: (key: string) => void): { remove(): void };
    }
    declare const defaultStorage: Storage;
    export function createMMKVHook<T>(read: (storage: Storage, key: string) => T) {
      return (key: string, instance?: Storage): [T] => {
        const storage = instance ?? defaultStorage;
        const value = useSyncExternalStore(
          useCallback((notify: () => void) => {
            const listener = storage.addOnValueChangedListener(changed => {
              if (changed === key) notify();
            });
            return () => listener.remove();
          }, [key, storage]),
          useCallback(() => read(storage, key), [key, storage]),
        );
        return [value];
      };
    }`,
  'hook.ts': `import { createMMKVHook } from './factory';
    export const useMMKVString = createMMKVHook((storage, key) => storage.getString(key));`,
  'index.tsx': `import { View } from 'react-native';
    import type { Storage } from './factory';
    import { useMMKVString } from './hook';
    export { useMMKVString };
    export function Consumer({ name, storage }: { name: string; storage: Storage }) {
      const [value] = useMMKVString(name, storage);
      return <View testID={value} />;
    }`,
};

function makeStorage(prefix: string) {
  const values = new Map([
    ['a', prefix + 'a'],
    ['b', prefix + 'b'],
  ]);
  const listeners = new Set<(key: string) => void>();
  let reads = 0;
  return {
    listeners,
    get reads() {
      return reads;
    },
    getString(key: string) {
      reads++;
      return values.get(key);
    },
    set(key: string, value: string) {
      values.set(key, value);
      listeners.forEach(listener => listener(key));
    },
    addOnValueChangedListener(fn: (key: string) => void) {
      listeners.add(fn);
      return { remove: () => listeners.delete(fn) };
    },
  };
}

type IStorage = ReturnType<typeof makeStorage>;
type IPort = {
  Consumer: (props: { name: string; storage: IStorage }) => JSX.Element;
  useMMKVString: (
    key: string,
    instance: IStorage,
  ) => () => [string | undefined];
};
const live = createLiveTree(installRecordingFabric());
const root = 90_951;

async function shows(value: string) {
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(
    live.findLive(live.appRoot(), node => node.props.testID === value),
  ).toBeDefined();
}

function mountConsumer(port: IPort, first: IStorage, fixed: IStorage) {
  const [name, setName] = createSignal('a');
  const [storage, setStorage] = createSignal(first);
  mount(root, () => {
    expect(port.useMMKVString('a', fixed)()[0]).toBe('fixed-a');
    return createComponent(port.Consumer, {
      get name() {
        return name();
      },
      get storage() {
        return storage();
      },
    });
  });
  return { setName, setStorage };
}

it('switches the Solid subscription on key and instance changes and cleans up on unmount', async () => {
  const output = portSource('solid-store-arguments', source, PORT_TARGET.solid);
  expect(statusOf(output, 'Consumer')).toBe('ported');
  const port: IPort = await import(
    /* @vite-ignore */ join(output.outDir, output.entryOut)
  );
  const first = makeStorage('first-');
  const fixed = makeStorage('fixed-');
  const { setName, setStorage } = mountConsumer(port, first, fixed);
  const second = makeStorage('second-');
  try {
    await shows('first-a');
    expect(first.listeners.size).toBe(1);
    const [original] = first.listeners;
    setName('b');
    await shows('first-b');
    expect(first.listeners.has(original)).toBe(false);
    expect(first.listeners.size).toBe(1);
    const before = first.reads;
    first.set('a', 'old-key');
    await shows('first-b');
    expect(first.reads).toBe(before);
    setStorage(second);
    await shows('second-b');
    expect(first.listeners.size).toBe(0);
    expect(second.listeners.size).toBe(1);
    first.set('b', 'old-instance');
    await shows('second-b');
    second.set('b', 'updated');
    await shows('updated');
  } finally {
    unmount(root);
  }
  expect(second.listeners.size).toBe(0);
  expect(fixed.listeners.size).toBe(0);
});
