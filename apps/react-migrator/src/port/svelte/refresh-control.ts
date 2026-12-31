import type { CallExpression, Expression, JSXElement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { dataCall, elementOf } from '../kept-elements.ts';
import { refuse } from '../ledger.ts';
import { isNativeImport } from '../native-value-imports.ts';
import { containsJsx } from '../react-shapes.ts';
import { isScrollHost } from '../shared-runtime/ported-component.ts';
import { takeAttributes } from '../vue-sfc/host-refs.ts';
import { PORT_RUNTIME } from '../vue-sfc/runtime-names.ts';
import {
  attributeValue,
  TAG_KIND,
  type ITag,
  type ITemplateHost,
} from '../vue-sfc/template.ts';

function cloneCalls(value: Expression): CallExpression[] {
  const calls: CallExpression[] = [];
  t.traverseFast(value, node => {
    if (
      t.isCallExpression(node) &&
      t.isIdentifier(node.callee, { name: 'cloneElement' })
    )
      calls.push(node);
  });
  return calls;
}

export function renderScrollRefreshControl(
  element: JSXElement,
  tag: ITag,
  host: ITemplateHost,
): boolean {
  if (tag.kind !== TAG_KIND.component || !isScrollHost(tag.name)) return false;
  const { rest, taken } = takeAttributes(element, attribute =>
    t.isJSXIdentifier(attribute.name, { name: 'refreshControl' }),
  );
  if (taken.length !== 1) return false;
  const attributes = element.openingElement.attributes;
  const hasFollowingSpread = attributes
    .slice(attributes.indexOf(taken[0]) + 1)
    .some(t.isJSXSpreadAttribute);
  const value = attributeValue(taken[0]);
  if (!value) return false;
  if (hasFollowingSpread && t.isJSXElement(value)) {
    return refuse('refreshControl followed by a spread: no rule');
  }
  if (t.isJSXElement(value) && value.children.length === 0) {
    if (value.openingElement.attributes.some(containsJsx)) {
      return refuse('nested markup in refreshControl: no rule');
    }
    host.runtime.add(PORT_RUNTIME.drawData);
    const drawn = dataCall({ ...elementOf(value, host), written: [] });
    drawn.extra = { ...drawn.extra, hookResult: true };
    element.openingElement.attributes = rest.openingElement.attributes;
    element.children.unshift(t.jsxExpressionContainer(drawn));
    return false;
  }
  const calls = cloneCalls(value);
  if (calls.length === 0) return false;
  for (const call of calls) call.extra = { ...call.extra, hookResult: true };
  if (hasFollowingSpread)
    return refuse('refreshControl followed by a spread: no rule');
  value.extra = { ...value.extra, hookResult: true };
  element.openingElement.attributes = rest.openingElement.attributes;
  element.children.unshift(t.jsxExpressionContainer(value));
  return true;
}

export function hasClonedRefreshControl(element: JSXElement): boolean {
  const { taken } = takeAttributes(element, attribute =>
    t.isJSXIdentifier(attribute.name, { name: 'refreshControl' }),
  );
  if (taken.length !== 1) return false;
  const value = attributeValue(taken[0]);
  return value !== null && cloneCalls(value).length > 0;
}

export function renderListRefreshControl(
  element: JSXElement,
  tag: ITag,
  host: ITemplateHost,
  snippets: string[],
): boolean {
  if (tag.kind !== TAG_KIND.component) return false;
  if (!isNativeImport(host.body.scope, tag.name, 'FlatList')) return false;
  const { taken } = takeAttributes(element, attribute =>
    t.isJSXIdentifier(attribute.name, { name: 'refreshControl' }),
  );
  if (taken.length !== 1) return false;
  const value = attributeValue(taken[0]);
  if (!value) return false;
  const calls = cloneCalls(value);
  if (calls.length !== 1 || !t.isIdentifier(calls[0].arguments[0]))
    return false;
  const input = calls[0].arguments[0];
  const asSnippet = t.binaryExpression(
    '===',
    t.unaryExpression('typeof', t.cloneNode(input)),
    t.stringLiteral('function'),
  );
  const refresh = t.conditionalExpression(asSnippet, t.cloneNode(input), value);
  const derived = host.hoist(
    host.body.scope.generateUid('refreshControl'),
    t.callExpression(t.identifier('$derived'), [refresh]),
  );
  const snippet = host.body.scope.generateUid('refreshControlSnippet');
  host.runtime.add(PORT_RUNTIME.drawNode);
  snippets.push(
    `{#snippet ${snippet}()}<DrawNode value={${derived}} />{/snippet}`,
  );
  taken[0].value = t.jsxExpressionContainer(
    t.conditionalExpression(
      t.identifier(derived),
      t.identifier(snippet),
      t.identifier('undefined'),
    ),
  );
  return true;
}

export function lowerRefreshControlAttribute(
  name: string,
  value: Expression,
  host: ITemplateHost,
): string | null {
  if (name !== 'refreshControl' || !t.isJSXElement(value)) return null;
  if (value.children.length !== 0) return null;
  const opening = value.openingElement;
  if (opening.attributes.some(containsJsx)) return null;
  if (!t.isJSXIdentifier(opening.name)) return null;
  if (host.tagOf(opening.name).kind !== TAG_KIND.component) return null;
  host.runtime.add(PORT_RUNTIME.drawData);
  const expression = dataCall({ ...elementOf(value, host), written: [] });
  return `${name}={${printCode(expression)}}`;
}
