// A React context as an Angular token holding a signal, copied next to a port that declares one
import { InjectionToken, inject, signal } from '@angular/core';
import type { Provider, Signal, WritableSignal } from '@angular/core';

const KEPT_PROVIDER = Symbol.for('symbiote.migrator.kept-context-provider');
const KEPT_CONTEXTS = new InjectionToken<
  Map<InjectionToken<unknown>, WritableSignal<unknown>>
>('KeptContexts');
export type IKeptProvider<TValue = unknown> = {
  readonly [KEPT_PROVIDER]: true;
  readonly token: InjectionToken<Signal<TValue>>;
  readonly fallback: TValue;
  readonly slot: (
    slots: Map<InjectionToken<unknown>, WritableSignal<unknown>>,
  ) => WritableSignal<unknown>;
};
export type IContextBridge<TValue> = {
  provide: (factory: () => Signal<TValue>) => Provider;
  read: () => Signal<TValue>;
  Provider: IKeptProvider<TValue>;
  keptMapProvider: Provider;
  keptContexts: typeof KEPT_CONTEXTS;
  keptProvider: () => Provider;
};
function keptContextSlot(
  slots: Map<InjectionToken<unknown>, WritableSignal<unknown>>,
  provider: IKeptProvider,
): WritableSignal<unknown> {
  let slot = slots.get(provider.token);
  if (!slot) {
    slot = signal<unknown>(provider.fallback);
    slots.set(provider.token, slot);
  }
  return slot;
}
// With no Provider above, a read gets the fallback, as `useContext` gets `createContext`'s default
export function createContextBridge<TValue>(
  name: string,
  fallback: TValue,
): IContextBridge<TValue> {
  const token = new InjectionToken<Signal<TValue>>(name);
  const unprovided = signal(fallback).asReadonly();
  const marker: IKeptProvider<TValue> = {
    [KEPT_PROVIDER]: true,
    token,
    fallback,
    slot: slots => keptContextSlot(slots, marker),
  };
  return {
    provide: factory => ({ provide: token, useFactory: factory }),
    read: () => inject(token, { optional: true, skipSelf: true }) ?? unprovided,
    Provider: marker,
    keptMapProvider: { provide: KEPT_CONTEXTS, useFactory: () => new Map() },
    keptContexts: KEPT_CONTEXTS,
    keptProvider: () => ({
      provide: token,
      useFactory: () =>
        keptContextSlot(
          inject(KEPT_CONTEXTS, { self: true }),
          marker,
        ).asReadonly(),
    }),
  };
}
