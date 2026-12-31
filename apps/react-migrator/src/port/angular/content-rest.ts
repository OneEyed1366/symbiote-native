import type { Expression, JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { isDrawn } from './content-tree.ts';
import type { IContent } from './content-tree.ts';

// `whole-props` restores named props inside the cast alongside `...rest`
function spreadsRest(value: Expression, name: string): boolean {
  if (t.isTSAsExpression(value)) return spreadsRest(value.expression, name);
  if (t.isObjectExpression(value))
    return value.properties.some(
      prop => t.isSpreadElement(prop) && spreadsRest(prop.argument, name),
    );
  return t.isIdentifier(value, { name });
}

export function projectRest(
  element: JSXElement,
  content: IContent,
  name: string,
) {
  if (content.isFromRest !== false) return;
  const hasRestSpread = element.openingElement.attributes.some(
    attr => t.isJSXSpreadAttribute(attr) && spreadsRest(attr.argument, name),
  );
  if (hasRestSpread) {
    content.isFromRest = true;
    content.isProjected = true;
  }
}

export function projectChildren(content: IContent, name: string) {
  for (const part of content.parts) {
    if (!isDrawn(part)) continue;
    if (part.isComponent) projectRest(part.element, part.content, name);
    projectChildren(part.content, name);
  }
}
