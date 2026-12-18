// A React context as an Angular token holding a signal, copied next to a port that declares one
import { InjectionToken, inject, signal } from '@angular/core';
import type { Provider, Signal } from '@angular/core';

export type IContextBridge<TValue> = {
  // A component lists it in its `providers`
  provide: (factory: () => Signal<TValue>) => Provider;
  read: () => Signal<TValue>;
};

// With no Provider above, a read gets the fallback, as `useContext` gets `createContext`'s default
export function createContextBridge<TValue>(
  name: string,
  fallback: TValue,
): IContextBridge<TValue> {
  const token = new InjectionToken<Signal<TValue>>(name);
  const unprovided = signal(fallback).asReadonly();
  return {
    provide: factory => ({ provide: token, useFactory: factory }),
    // As in React, a component does not see the value it provides itself
    read: () => inject(token, { optional: true, skipSelf: true }) ?? unprovided,
  };
}
