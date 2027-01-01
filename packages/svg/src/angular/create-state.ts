// React's `useState` over a signal: the setter takes a value or an updater, an equal one is skipped
import { signal, untracked } from '@angular/core';
import type { Signal } from '@angular/core';
import { createSetter } from '@symbiote-native/engine/port-runtime';

type ICreatedState<TValue> = [
  Signal<TValue>,
  ReturnType<typeof createSetter<TValue>>,
];

// As React's `useState`, it takes no argument for a state that starts as `undefined`
export function createState<TValue>(initial: TValue): ICreatedState<TValue>;
export function createState<TValue = undefined>(): ICreatedState<
  TValue | undefined
>;
export function createState<TValue>(
  initial?: TValue,
): ICreatedState<TValue | undefined> {
  const state = signal<TValue | undefined>(initial);
  // An updater reads untracked, so an effect that calls the setter does not rerun on its own write
  const set = createSetter<TValue | undefined>(
    () => untracked(state),
    next => state.set(next),
  );
  return [state.asReadonly(), set];
}
