import { join } from 'node:path';
import '../../slow-compile.fixture';
import {
  defineComponent,
  h,
  nextTick,
  ref,
  shallowRef,
} from '@vue/runtime-core';
import type { Component, ComputedRef } from '@vue/runtime-core';
import { expect, it } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { typecheckPort } from '../../oracle/typecheck';
import { PORT_TARGET } from '../port-package';
import { portSource, statusOf } from '../rules-harness';

const files = {
  'factory.ts': `import { useCallback, useSyncExternalStore } from 'react';
    export interface Store {
      get(key: string): string;
      listen(fn: (key: string) => void): () => void;
    }
    declare const fallback: Store;
    export function createValueHook<T>(read: (store: Store, key: string) => T) {
      return (key: string, instance?: Store): [T] => {
        const store = instance ?? fallback;
        const value = useSyncExternalStore(
          useCallback((notify: () => void) => store.listen(changed => {
            if (changed === key) notify();
          }), [key, store]),
          useCallback(() => read(store, key), [key, store]),
        );
        return [value];
      };
    }`,
  'hook.ts': `import { createValueHook } from './factory';
    import type { Store } from './factory';
    export const useValue = createValueHook((store, key) => store.get(key));
    export function useOptional(key: string, instance?: Store) {
      return useValue(key, instance);
    }`,
  'index.tsx': `import { View } from 'react-native';
    import { useValue } from './hook';
    import type { Store } from './factory';
    export { useValue };
    export function Screen({ name, store }: { name: string; store: Store }) {
      const [text] = useValue(name, store);
      return <View testID={text} />;
    }`,
};

function storage(prefix: string) {
  const listeners = new Set<(key: string) => void>();
  let suffix = '';
  let removed = 0;
  return {
    get: (key: string) => prefix + key + suffix,
    listen(fn: (key: string) => void) {
      listeners.add(fn);
      return () => {
        removed++;
        listeners.delete(fn);
      };
    },
    write(key: string) {
      suffix += '!';
      listeners.forEach(listener => listener(key));
    },
    listeners,
    get removed() {
      return removed;
    },
  };
}

type IStore = ReturnType<typeof storage>;
const host = installRecordingFabric();

it('switches subscriptions on key and instance changes and keeps direct calls working', async () => {
  const port = portSource('store-arguments/run', files);
  expect(statusOf(port, 'Screen')).toBe('ported');
  const {
    Screen,
    useValue,
  }: {
    Screen: Component;
    useValue: (name: string, store: IStore) => ComputedRef<[string]>;
  } = await import(/* @vite-ignore */ join(port.outDir, port.entryOut));
  const first = storage('one');
  const fixed = storage('static');
  const store = shallowRef(first);
  const name = ref('a');
  const app = defineComponent({
    setup() {
      expect(useValue('x', fixed).value).toEqual(['staticx']);
      return () => h(Screen, { name: name.value, store: store.value });
    },
  });
  const shows = (id: string) =>
    expect(host.find(node => node.props.testID === id)).toBeDefined();
  const second = storage('two');
  mount(291, app);
  try {
    await nextTick();
    shows('onea');
    name.value = 'b';
    await nextTick();
    expect(first.removed).toBe(1);
    expect(first.listeners.size).toBe(1);
    shows('oneb');
    first.write('a');
    await nextTick();
    shows('oneb');
    store.value = second;
    await nextTick();
    expect(first.listeners.size).toBe(0);
    expect(second.listeners.size).toBe(1);
    shows('twob');
    first.write('b');
    await nextTick();
    shows('twob');
    second.write('b');
    await nextTick();
    shows('twob!');
  } finally {
    unmount(291);
  }
  expect(second.listeners.size).toBe(0);
  expect(fixed.listeners.size).toBe(0);
});

it.each(
  Object.values(PORT_TARGET).filter(target => target !== PORT_TARGET.react),
)('checks a generated store consumer in %s', target => {
  const port = portSource(`store-arguments/${target}`, files, target);
  expect(statusOf(port, 'Screen')).toBe('ported');
  expect(typecheckPort(port.outDir, target)).toEqual([]);
});
