// `{...first} {...second}` as one props object read lazily, so a getter stays reactive
export function mergeProps<TFirst extends object, TSecond extends object>(
  first: TFirst,
  second: TSecond,
): TFirst & TSecond;
export function mergeProps(first: object, second: object): object {
  const sourceOf = (key: PropertyKey): object =>
    Reflect.has(second, key) ? second : first;
  const valueOf = (key: PropertyKey): unknown =>
    Reflect.get(sourceOf(key), key);
  return new Proxy(
    {},
    {
      get: (_, key) => valueOf(key),
      has: (_, key) => Reflect.has(sourceOf(key), key),
      ownKeys: () => [
        ...new Set([...Reflect.ownKeys(first), ...Reflect.ownKeys(second)]),
      ],
      getOwnPropertyDescriptor: (_, key) => {
        if (!Reflect.has(sourceOf(key), key)) return undefined;
        return {
          enumerable: true,
          configurable: true,
          get: () => valueOf(key),
        };
      },
    },
  );
}
