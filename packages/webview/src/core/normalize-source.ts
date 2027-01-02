const HEADERS_KEY = 'headers';

export function normalizeSource(source: unknown): unknown {
  if (typeof source !== 'object' || source === null) return source;
  return Object.fromEntries(
    Object.entries(source).map(([key, value]) => [
      key,
      key === HEADERS_KEY && value && typeof value === 'object'
        ? Object.entries(value).map(([name, headerValue]) => ({ name, value: headerValue }))
        : value,
    ]),
  );
}
