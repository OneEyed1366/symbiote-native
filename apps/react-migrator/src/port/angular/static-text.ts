// `<Text>words</Text>`: words a template writes where a view holds nothing but them
import type { JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

// What JSX makes of the lines of text between the tags, null where a child is no text
export function staticTextOf(element: JSXElement): string | null {
  const isAllText = element.children.every(each => t.isJSXText(each));
  if (!isAllText) return null;
  const words = t.react
    .buildChildren(element)
    .flatMap(each => (t.isStringLiteral(each) ? [each.value] : []));
  return words.length === 0 ? null : words.join('');
}

// Angular reads `{`, `}` and `@` in a template, and the class writes it inside a quoted string
const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '{': '&#123;',
  '}': '&#125;',
  '@': '&#64;',
  "'": '&#39;',
  '\\': '&#92;',
};

export const escapedTemplateText = (text: string): string =>
  text.replace(/[&<{}@'\\]/g, each => ESCAPES[each] ?? each);
