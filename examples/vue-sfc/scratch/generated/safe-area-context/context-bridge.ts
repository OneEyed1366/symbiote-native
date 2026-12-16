// A React context as Vue provide/inject: copied next to every port that declares a context
import {
  defineComponent,
  inject,
  provide,
  shallowRef,
} from '@vue/runtime-core';
import type { Component, InjectionKey, Ref } from '@vue/runtime-core';

export type IContextBridge<TValue> = {
  provide: (value: Readonly<Ref<TValue>>) => void;
  read: () => Readonly<Ref<TValue>>;
  // `Context.Consumer`: its render-prop child is the default scoped slot, called with the value
  Consumer: Component;
};

// With no Provider above, a read gets the fallback, as `useContext` gets `createContext`'s default
export function createContextBridge<TValue>(
  name: string,
  fallback: TValue,
): IContextBridge<TValue> {
  const key: InjectionKey<Readonly<Ref<TValue>>> = Symbol(name);
  const fallbackRef = shallowRef(fallback);
  const read = (): Readonly<Ref<TValue>> => inject(key, fallbackRef);
  const Consumer = defineComponent((_, { slots }) => {
    const value = read();
    return () => slots.default?.(value.value);
  });
  return { provide: value => provide(key, value), read, Consumer };
}
