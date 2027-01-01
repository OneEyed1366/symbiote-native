type IDependencies = (() => unknown)[];
type IScheduleEffect = (run: () => unknown, deps?: IDependencies) => void;

export function mountHandleReader<T extends object>(
  make: () => T | null,
  schedule: IScheduleEffect,
  slot: { current: T | null },
  deps?: IDependencies,
) {
  schedule(() => {
    slot.current = make();
    return () => {
      slot.current = null;
    };
  }, deps);

  return <Key extends keyof T>(key: Key): T[Key] => {
    const node = slot.current;
    if (node === null) throw new Error('The native handle is not attached');
    const value = node[key];
    if (typeof value !== 'function') return value;
    return new Proxy(value, {
      apply: (method, _receiver, args) => Reflect.apply(method, node, args),
    });
  };
}
