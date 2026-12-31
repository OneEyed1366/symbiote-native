// React's `setState` over one writable holder: copied next to every port that passes a setter on
type IUpdater<TValue> = (previous: TValue) => TValue;

// As React does, a function handed to the setter is taken as an updater
const isUpdater = <TValue>(
  next: TValue | IUpdater<TValue>,
): next is IUpdater<TValue> => typeof next === 'function';

// `read` runs for an updater only, so a plain value subscribes its caller to nothing
export function createSetter<TValue>(
  read: () => TValue,
  write: (next: TValue) => void,
): (next: TValue | IUpdater<TValue>) => void {
  return next => write(isUpdater(next) ? next(read()) : next);
}
