// Detects `Object.entries(rest)` / `Object.keys(rest)` splits that drop symbol-keyed `{@attach}`

import type { ForOfStatement, JSXElement, Node } from '@babel/types';
import { singleStatementOf } from '../vue-sfc/ref-ast.ts';
import { babelTypes as t } from '../../source-graph.ts';
import type { ITemplateHost } from '../vue-sfc/template.ts';

function isObjectKeyEnumeration(node: Node, restName: string): boolean {
  if (!t.isCallExpression(node)) return false;
  if (!t.isMemberExpression(node.callee, { computed: false })) return false;
  if (!t.isIdentifier(node.callee.object, { name: 'Object' })) return false;
  if (!t.isIdentifier(node.callee.property)) return false;
  const method = node.callee.property.name;
  if (method !== 'entries' && method !== 'keys') return false;
  return t.isIdentifier(node.arguments[0], { name: restName });
}

function restDestination(
  loop: ForOfStatement,
  restName: string,
): string | null {
  if (!isObjectKeyEnumeration(loop.right, restName)) return null;
  if (!t.isVariableDeclaration(loop.left)) return null;
  const pattern = loop.left.declarations[0]?.id;
  const [key, value] = t.isArrayPattern(pattern) ? pattern.elements : [pattern];
  if (!t.isIdentifier(key)) return null;
  const split = singleStatementOf(loop.body);
  if (!t.isIfStatement(split) || !split.alternate) return null;
  const fallback = singleStatementOf(split.alternate);
  if (!t.isExpressionStatement(fallback)) return null;
  if (!t.isAssignmentExpression(fallback.expression, { operator: '=' }))
    return null;
  const { left, right } = fallback.expression;
  if (!t.isMemberExpression(left, { computed: true })) return null;
  if (!t.isIdentifier(left.object) || !t.isNodesEquivalent(left.property, key))
    return null;
  const source = value ?? t.memberExpression(t.identifier(restName), key, true);
  return t.isNodesEquivalent(right, source) ? left.object.name : null;
}

export function spreadsFilteredRest(
  element: JSXElement,
  host: ITemplateHost,
): boolean {
  const { restName } = host;
  if (restName === null) return false;
  const spreads = new Set<string>();
  for (const attr of element.openingElement.attributes) {
    if (t.isJSXSpreadAttribute(attr) && t.isIdentifier(attr.argument))
      spreads.add(attr.argument.name);
  }
  if (!spreads.size) return false;
  let found = false;
  t.traverseFast(host.body.node, node => {
    if (!t.isForOfStatement(node)) return;
    const destination = restDestination(node, restName);
    if (destination && spreads.has(destination)) found = true;
  });
  return found;
}
