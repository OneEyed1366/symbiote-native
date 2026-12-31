import { renderer_snippet as rendererSnippet } from 'svelte/internal/client';

declare module 'svelte/internal/client' {
  export function renderer_snippet(
    renderer: typeof import('@symbiote-native/svelte/renderer').default,
    draw: (anchor: import('svelte').ComponentInternals) => void,
  ): import('svelte').Snippet;
}

// `{...first} {...second}` as one props object read lazily, so a getter stays reactive
export function mergeProps<TFirst extends object, TSecond extends object>(
  first: TFirst | (() => TFirst),
  second: TSecond | (() => TSecond),
): TFirst & TSecond;
export function mergeProps(
  first: object | (() => object),
  second: object | (() => object),
): object {
  const left = (): object => (typeof first === 'function' ? first() : first);
  const right = (): object =>
    typeof second === 'function' ? second() : second;
  const isEnumerable = (source: object, key: PropertyKey): boolean =>
    Object.prototype.propertyIsEnumerable.call(source, key);
  const keysOf = (source: object) =>
    Reflect.ownKeys(source).filter(key => isEnumerable(source, key));
  const sourceOf = (key: PropertyKey): object | undefined => {
    const preferred = right();
    if (isEnumerable(preferred, key)) return preferred;
    const fallback = left();
    return isEnumerable(fallback, key) ? fallback : undefined;
  };
  const valueOf = (key: PropertyKey, target: object = {}): unknown => {
    const source = sourceOf(key);
    return Reflect.get(source ?? target, key);
  };
  return new Proxy(
    {},
    {
      get: (target, key) => valueOf(key, target),
      has: (target, key) =>
        sourceOf(key) !== undefined || Reflect.has(target, key),
      ownKeys: () => [...new Set([...keysOf(left()), ...keysOf(right())])],
      getOwnPropertyDescriptor: (_, key) => {
        if (sourceOf(key) === undefined) return undefined;
        return {
          enumerable: true,
          configurable: true,
          get: () => valueOf(key),
        };
      },
    },
  );
}

mergeProps.snippet = rendererSnippet;
