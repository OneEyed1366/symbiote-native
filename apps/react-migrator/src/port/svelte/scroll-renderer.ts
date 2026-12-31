// Lowers a `renderScrollComponent` arrow returning JSX into a Svelte snippet

import type { Expression } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { attrsType, printCode } from '../codegen.ts';
import {
  TAG_KIND,
  renderAttributes,
  type ITemplateHost,
} from '../vue-sfc/template.ts';

export {
  lowerRefreshControlAttribute,
  hasClonedRefreshControl,
  renderScrollRefreshControl,
  renderListRefreshControl,
} from './refresh-control.ts';

const RENDER_SCROLL_PROP = 'renderScrollComponent';

export function lowerSvelteScrollRenderer(
  name: string,
  value: Expression,
  host: ITemplateHost,
  snippets: string[],
): string | null {
  if (name !== RENDER_SCROLL_PROP) return null;
  if (!t.isArrowFunctionExpression(value) && !t.isFunctionExpression(value))
    return null;
  if (!t.isJSXElement(value.body) || value.body.children.length > 0)
    return null;
  const tag = host.tagOf(value.body.openingElement.name);
  if (tag.kind !== TAG_KIND.component) return null;
  const [firstParam] = value.params;
  if (value.params.length > 1) return null;
  if (firstParam && !t.isIdentifier(firstParam)) return null;
  const annotation = firstParam?.typeAnnotation;
  const type = t.isTSTypeAnnotation(annotation)
    ? annotation.typeAnnotation
    : attrsType();
  const param = firstParam ? `${firstParam.name}: ${printCode(type)}` : '';
  const attributes = renderAttributes(value.body, host);
  const snippet = host.body.scope.generateUid('renderScroll');
  snippets.push(
    `{#snippet ${snippet}(${param})}<${tag.name}${attributes} />{/snippet}`,
  );
  return `${RENDER_SCROLL_PROP}={${snippet}}`;
}
