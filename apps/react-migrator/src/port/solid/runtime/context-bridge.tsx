/** @jsxImportSource @symbiote-native/solid */
// A React context as a Solid context holding an accessor, copied next to a port that declares one
import { createContext, useContext } from 'solid-js';
import type { Accessor, ContextProviderComponent } from 'solid-js';
import type { JSX } from '@symbiote-native/solid/jsx-runtime';

export type IContextBridge<TValue> = {
  Provider: ContextProviderComponent<Accessor<TValue>>;
  KeptProvider: ContextProviderComponent<TValue>;
  read: () => Accessor<TValue>;
  // `Context.Consumer`: its child function is called with the value, again on every change
  Consumer: (props: {
    children: (value: TValue) => JSX.Element;
  }) => JSX.Element;
};

// With no Provider above, a read gets the fallback, as `useContext` gets `createContext`'s default
export function createContextBridge<TValue>(
  name: string,
  fallback: TValue,
): IContextBridge<TValue> {
  const context = createContext<Accessor<TValue>>(() => fallback, { name });
  const read = (): Accessor<TValue> => useContext(context);
  const Consumer = (props: {
    children: (value: TValue) => JSX.Element;
  }): JSX.Element => {
    const value = read();
    return <>{props.children(value())}</>;
  };
  const KeptProvider: ContextProviderComponent<TValue> = props => (
    <context.Provider value={() => props.value}>
      {props.children}
    </context.Provider>
  );
  return { Provider: context.Provider, KeptProvider, read, Consumer };
}
