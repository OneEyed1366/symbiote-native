// React's `useState` over a signal for a value of any type, a function stored in it included
import { createSignal, untrack } from 'solid-js';
import type { Accessor } from 'solid-js';
import { createSetter } from '@symbiote-native/engine/port-runtime';

type ICreatedState<TValue> = [
  Accessor<TValue>,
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
  const [read, write] = createSignal<TValue | undefined>(initial);
  // Wrapped, so Solid stores the value where it would call one that is a function
  const set = createSetter<TValue | undefined>(
    () => untrack(read),
    next => {
      write(() => next);
    },
  );
  return [read, set];
}
