// `Children` and `cloneElement` of React, over what a kept class or reader holds as its children
import { childKeyPath, keyPrefix, mappedChildKey } from '@symbiote-native/engine/port-runtime';
import { drawData, isDrawnElement, readElementKey } from './ported-component';
import type { IDrawn } from './ported-component';

export const CHILD_ITEMS = Symbol('symbiote-child-items');

export class ChildToken {
  constructor(
    readonly props: object,
    readonly key = readElementKey(props),
  ) {}
}

export const isToken = (value: unknown): value is ChildToken =>
  value instanceof ChildToken;

// What a caller types an element as: `ReactElement<P>` is `{ props: P }` on this target
type IElement = { props: object };
type IChildSource = { readonly [CHILD_ITEMS]: unknown };

const isChildSource = (value: unknown): value is IChildSource =>
  (typeof value === 'object' || typeof value === 'function') &&
  value !== null &&
  CHILD_ITEMS in value;

export const isValidElement = (value: unknown): value is ChildToken | IDrawn =>
  isToken(value) || isDrawnElement(value);

function elementKey(element: IElement): string | null {
  if (isToken(element)) return element.key;
  if (isDrawnElement(element)) return element.key ?? null;
  return readElementKey(element);
}

export function cloneElement<TElement extends IElement>(
  element: TElement,
  extra?: Partial<TElement['props']>,
): TElement;
export function cloneElement(element: IElement, extra?: object): unknown {
  const key = readElementKey(extra) ?? elementKey(element);
  const props = { ...element.props, ...extra };
  if (!isDrawnElement(element)) return new ChildToken(props, key);
  const children =
    extra && Object.hasOwn(extra, 'children')
      ? Reflect.get(extra, 'children')
      : element.children;
  return drawData({ ...element, props, key, children });
}

export function indexDrawnChildren(
  children: readonly unknown[],
): Map<string | number, unknown> {
  const entries = new Map<string | number, unknown>();
  for (const [index, value] of children.entries()) {
    const key = isDrawnElement(value) ? elementKey(value) : null;
    entries.set(key === null || entries.has(key) ? index : key, value);
  }
  return entries;
}

type IVisit = (child: unknown, key: string) => unknown[];

function withKey(child: ChildToken | IDrawn, key: string): ChildToken | IDrawn {
  return isToken(child)
    ? new ChildToken(child.props, key)
    : drawData({ ...child, key });
}

// `toArray` rebases keys, while callbacks passed to `map` still see the original tokens
function flat(source: unknown, path: string, visit?: IVisit): unknown[] {
  if (isChildSource(source)) return flat(source[CHILD_ITEMS], path, visit);
  if (Array.isArray(source)) {
    return Array.from(source, (child, index) => {
      const key = isValidElement(child) ? elementKey(child) : null;
      return flat(child, childKeyPath(key, index, path), visit);
    }).flat();
  }
  if (source == null || typeof source === 'boolean') {
    return visit?.(null, path || childKeyPath(null, 0, '')) ?? [];
  }
  const element = isValidElement(source) ? source : null;
  const key =
    path || childKeyPath(element === null ? null : elementKey(element), 0, '');
  if (visit) return visit(source, key);
  return [element === null ? source : withKey(element, key)];
}

// The callback picks the child type, so the runtime calls it via `Reflect.apply`
type IRead<TResult> = (child: never, index: number) => TResult;

function mappedItems(mapped: unknown, child: unknown, key: string): unknown[] {
  if (mapped == null) return [];
  if (Array.isArray(mapped)) {
    const prefix = keyPrefix(key);
    return flat(mapped, '', (item, nested) => {
      if (item === null) return [];
      return [
        isValidElement(item) ? withKey(item, `${prefix}${nested}`) : item,
      ];
    });
  }
  if (!isValidElement(mapped)) return [mapped];
  const mappedKey = elementKey(mapped);
  const originalKey = isValidElement(child) ? elementKey(child) : null;
  return [withKey(mapped, mappedChildKey(key, originalKey, mappedKey))];
}

// A recursive child list can only return leaves once it stops repeating the same array type
type IMapped<T, Seen = never> = T extends readonly (infer Item)[]
  ? T extends Seen
    ? never
    : IMapped<Item, Seen | T>
  : NonNullable<T>;
type IMapResult<TSource, TResult> =
  TSource extends NonNullable<unknown> ? IMapped<TResult>[] : TSource;

function mapChildren<TSource, TResult>(
  children: TSource,
  read: IRead<TResult>,
): IMapResult<TSource, TResult>;
function mapChildren(children: unknown, read: IRead<unknown>) {
  if (children == null) return children;
  let index = 0;
  return flat(children, '', (child, key) =>
    mappedItems(Reflect.apply(read, undefined, [child, index++]), child, key),
  );
}

export const Children = {
  map: mapChildren,
  forEach: (children: unknown, read: IRead<void>): void => {
    mapChildren(children, (child, index) => {
      read(child, index);
    });
  },
  count: (children: unknown): number => {
    let count = 0;
    mapChildren(children, () => {
      count++;
    });
    return count;
  },
  toArray: (children: unknown) => flat(children, ''),
};
