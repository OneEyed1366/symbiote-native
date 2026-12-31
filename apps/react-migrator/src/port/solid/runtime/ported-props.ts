// How a component reads the props of its children as data, and how a child with no view answers
import { useContext } from 'solid-js';
import type { JSX } from 'solid-js';
import { ChildToken, READING, isToken, readChildren } from './child-token';

// Вне `READING` сохраняем исходный `throw null` у элементов списка
export function asChild(props: object, fallback?: () => never): JSX.Element;
export function asChild(props: object, fallback?: () => never): unknown {
  return useContext(READING) ? new ChildToken(props) : (fallback?.() ?? null);
}

// The children as React's elements, in the order they are written. A child with a view of its
// own is not one: it draws, and the reader reads the props of the ones with none
export function childElements<TProps extends object = Record<string, unknown>>(
  content: () => JSX.Element,
): { props: TProps }[];
export function childElements(content: () => JSX.Element): { props: object }[] {
  return readChildren(content)
    .toArray()
    .flatMap(each => (isToken(each) ? [each] : []));
}
