const KEY_RADIX = 36;

export const keyPrefix = (key: string): string =>
  `${key.replace(/\/+/g, '$&/')}/`;

export function mappedChildKey(
  path: string,
  original: PropertyKey | null,
  mapped: PropertyKey | null,
): string {
  return mapped !== null && mapped !== original
    ? keyPrefix(String(mapped)) + path
    : path;
}

export function childKeyPath(
  key: PropertyKey | null,
  index: number,
  parent: string,
): string {
  const segment =
    key === null
      ? index.toString(KEY_RADIX)
      : `$${String(key).replace(/[=:]/g, sign => (sign === '=' ? '=0' : '=2'))}`;
  const prefix = parent === '' ? '.' : `${parent}:`;
  return `${prefix}${segment}`;
}
