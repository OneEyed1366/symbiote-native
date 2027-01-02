// What a child with no view hands a parent that reads it: its props, in a token that draws nothing
import {
  children as resolveChildren,
  createComponent,
  createContext,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { isToken } from '@symbiote-native/engine/port-runtime';

export { ChildToken, isToken } from '@symbiote-native/engine/port-runtime';

export const READING = createContext(false);

// What a reader does not draw: a token answers a parent that asked, and is nothing to a view
export function withoutTokens(value: unknown): unknown {
  if (Array.isArray(value))
    return value.filter(each => !isToken(each)).map(withoutTokens);
  return isToken(value) ? undefined : value;
}

// The content as it resolves for a reader, which a child with no view answers with its props
export function readChildren(content: () => JSX.Element) {
  return resolveChildren(() =>
    createComponent(READING.Provider, {
      value: true,
      get children() {
        return content();
      },
    }),
  );
}
