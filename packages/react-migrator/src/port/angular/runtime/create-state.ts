// React's `useState` over a signal: the setter takes a value or an updater, an equal one is skipped
import { signal } from '@angular/core';
import type { Signal } from '@angular/core';

type IUpdater<TValue> = (current: TValue) => TValue;

// As React does, a function handed to the setter is taken as an updater
const isUpdater = <TValue>(next: TValue | IUpdater<TValue>): next is IUpdater<TValue> =>
  typeof next === 'function';

export function createState<TValue>(initial: TValue): [Signal<TValue>, (next: TValue | IUpdater<TValue>) => void] {
  const state = signal(initial);
  const set = (next: TValue | IUpdater<TValue>): void => {
    if (isUpdater(next)) state.update(next);
    else state.set(next);
  };
  return [state.asReadonly(), set];
}
