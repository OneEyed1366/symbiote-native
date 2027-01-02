// A React context as Svelte context: copied next to every port that declares a context
import { getContext, setContext } from 'svelte';
import type { Component, Snippet } from 'svelte';
import ConsumerView from './context-consumer.svelte';
import ProviderView from './context-provider.svelte';
import { mergeProps } from './merge-props';

// Svelte context is a plain value, so it holds a getter that stays current
export type IContextBox<TValue> = { readonly current: TValue };

type IConsumerProps<TValue> = { children?: Snippet<[TValue]> };
type IProviderProps<TValue> = { value: TValue; children?: Snippet };

// With no Provider above, a read gets the fallback, as `useContext` gets `createContext`'s default
export function createContextBridge<TValue>(name: string, fallback: TValue) {
  const key = Symbol(name);
  const fallbackBox: IContextBox<TValue> = { current: fallback };
  const read = () =>
    getContext<IContextBox<TValue> | undefined>(key) ?? fallbackBox;
  // `Context.Consumer`: its render-prop child is the `children` snippet, called with the value
  const Consumer: Component<IConsumerProps<TValue>> = (internals, props) => {
    const box = read();
    const value = {
      get value() {
        return box.current;
      },
    };
    return ConsumerView(internals, mergeProps(props, value));
  };
  const provide = (value: IContextBox<TValue>): void => {
    setContext(key, value);
  };
  const Provider: Component<IProviderProps<TValue>> = (internals, props) => {
    provide({
      get current() {
        return props.value;
      },
    });
    return ProviderView(internals, props);
  };
  return { provide, read, Consumer, Provider };
}
