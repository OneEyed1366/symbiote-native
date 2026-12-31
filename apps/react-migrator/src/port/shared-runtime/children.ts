// `Children` and `cloneElement` of React, over what a kept class or reader holds as its children
import {
  RAW_TEXT_COMPONENT,
  VOID_COMPONENT,
  childrenOf,
  isAnchor,
  isSymbioteNode,
  propsOf,
} from '@symbiote-native/engine';
import type { ISymbioteNode } from '@symbiote-native/engine';
import { childKeyPath, keyPrefix, mappedChildKey } from './child-key';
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

type IHostElement = ISymbioteNode & { readonly key?: string | null };

// A drawn element sets `type`; a token or a live host node leaves it undefined
type IElementMatch = (ChildToken | IDrawn | IHostElement) & {
  readonly type?: string | object;
};

const isDataElement = (value: unknown): value is ChildToken | IDrawn =>
  isToken(value) || isDrawnElement(value);

const isHostElement = (value: unknown): value is IHostElement =>
  isSymbioteNode(value) &&
  !isAnchor(value) &&
  value.component !== VOID_COMPONENT &&
  value.component !== RAW_TEXT_COMPONENT;

export const isValidElement = (value: unknown): value is IElementMatch =>
  isDataElement(value) || isHostElement(value);

function elementKey(element: unknown): string | null {
  if (isToken(element)) return element.key;
  if (isDrawnElement(element)) return element.key ?? null;
  return typeof element === 'object' && element !== null
    ? readElementKey(element)
    : null;
}

function propsOfChildElement(element: unknown): object {
  return typeof element === 'object' &&
    element !== null &&
    'props' in element &&
    typeof element.props === 'object' &&
    element.props !== null
    ? element.props
    : {};
}

export function cloneElement<TElement extends IElement | IHostElement>(
  element: TElement,
  extra?: TElement extends IElement
    ? Partial<TElement['props']>
    : IDrawn['props'],
  ...extraChildren: unknown[]
): TElement extends IHostElement ? IDrawn : TElement;
// Matches `drawnElementType()` on svelte/angular callers expecting `ReactElement`
export function cloneElement(
  element: unknown,
  extra?: object,
  ...extraChildren: unknown[]
): IDrawn;
export function cloneElement(
  element: unknown,
  extra?: object,
  ...extraChildren: unknown[]
): unknown {
  const key = readElementKey(extra) ?? elementKey(element);
  const hasExtraChildren = extraChildren.length > 0;
  const nextChildren =
    extraChildren.length === 1 ? extraChildren[0] : extraChildren;
  let source: IDrawn;
  if (isHostElement(element)) {
    source = {
      type: element.component,
      props: propsOf(element),
      children: childrenOf(element),
    };
  } else if (isDrawnElement(element)) {
    source = element;
  } else {
    const sourceProps = propsOfChildElement(element);
    const tokenProps = hasExtraChildren
      ? { ...sourceProps, ...extra, children: nextChildren }
      : { ...sourceProps, ...extra };
    return new ChildToken(tokenProps, key);
  }
  const props = hasExtraChildren
    ? { ...source.props, ...extra, children: nextChildren }
    : { ...source.props, ...extra };
  let children: unknown = source.children;
  if (hasExtraChildren) {
    children = nextChildren;
  } else if (extra && Object.hasOwn(extra, 'children')) {
    children = Reflect.get(extra, 'children');
  }
  return drawData({ ...source, props, key, children });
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
  return [isDataElement(source) ? withKey(source, key) : source];
}

// The callback picks the child type, so the runtime calls it via `Reflect.apply`
type IRead<TChild = unknown, TResult = unknown> = (
  child: TChild,
  index: number,
) => TResult;

function mappedItems(mapped: unknown, child: unknown, key: string): unknown[] {
  if (mapped == null) return [];
  if (Array.isArray(mapped)) {
    const prefix = keyPrefix(key);
    return flat(mapped, '', (item, nested) => {
      if (item === null) return [];
      return [isDataElement(item) ? withKey(item, `${prefix}${nested}`) : item];
    });
  }
  if (!isDataElement(mapped)) return [mapped];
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

function mapChildren<TSource, TChild = unknown, TResult = unknown>(
  children: TSource,
  read: IRead<TChild, TResult>,
): IMapResult<TSource, TResult>;
function mapChildren(children: unknown, read: IRead<never, unknown>) {
  if (children == null) return children;
  let index = 0;
  return flat(children, '', (child, key) =>
    mappedItems(Reflect.apply(read, undefined, [child, index++]), child, key),
  );
}

const ONLY_CHILD_ERROR =
  'React.Children.only expected to receive a single React element child.';

function onlyChild<T>(children: T): T;
function onlyChild(children: unknown): unknown {
  if (isChildSource(children)) {
    const items = children[CHILD_ITEMS];
    if (Array.isArray(items)) {
      if (items.length === 1 && isValidElement(items[0])) return items[0];
      throw new Error(ONLY_CHILD_ERROR);
    }
    return onlyChild(items);
  }
  if (!isValidElement(children)) throw new Error(ONLY_CHILD_ERROR);
  return children;
}

// A host carries its Fabric name in `component`, while a drawn element keeps its original type
function onlyType(
  children: unknown,
): string | { name?: string; displayName?: string } {
  const child = onlyChild(children);
  if (isHostElement(child)) return child.component;
  if (isDrawnElement(child)) return child.type;
  return 'Unknown';
}

export const Children = {
  onlyType,
  map: mapChildren,
  forEach: <TChild = { type?: unknown } | null>(
    children: unknown,
    read: IRead<TChild, void>,
  ): void => {
    mapChildren(children, (child, index) => {
      Reflect.apply(read, undefined, [child, index]);
    });
  },
  count: (children: unknown): number => {
    let count = 0;
    mapChildren(children, () => {
      count++;
    });
    return count;
  },
  only: onlyChild,
  toArray: (children: unknown) => flat(children, ''),
};
