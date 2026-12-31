import type { NodePath } from '@babel/traverse';
import type { BlockStatement } from '@babel/types';
import { babelTypes as t, someNode } from '../../source-graph.ts';
import { REACT_API } from '../react-shapes.ts';
import { hookNameOf } from './hook-rules.ts';
import type { IHookRules } from './hook-rules.ts';
import { constDeclaration } from './hook-rules.ts';
import { CURRENT_PROP, memberAssignmentOf } from './ref-ast.ts';

// TypeScript loses the narrowing of a mutable property across the getter boundary
export function captureInitializedRef(
  returned: NodePath<import('@babel/types').ReturnStatement>,
): void {
  const value = returned.node.argument;
  if (!t.isMemberExpression(value, { computed: false })) return;
  if (!t.isIdentifier(value.property, { name: CURRENT_PROP })) return;
  if (!t.isIdentifier(value.object)) return;
  const guard = returned.getPrevSibling();
  if (!guard.isIfStatement() || guard.node.alternate) return;
  const { test, consequent } = guard.node;
  if (!t.isBinaryExpression(test, { operator: '===' })) return;
  if (!t.isNullLiteral(test.right) || !t.isNodesEquivalent(value, test.left))
    return;
  const last = t.isBlockStatement(consequent)
    ? consequent.body.at(-1)
    : consequent;
  const write = last && memberAssignmentOf(last);
  if (write?.object !== value.object.name || write.property !== CURRENT_PROP)
    return;
  const local = returned.scope.generateUidIdentifier('initial');
  returned.insertBefore(constDeclaration(local.name, value));
  returned.node.argument = local;
}

// Refs survive reads, narrowing of `current` belongs inside the getter
export function refPrefix(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
): number {
  let count = 0;
  for (const statement of body.node.body) {
    if (
      !t.isVariableDeclaration(statement) ||
      statement.declarations.length !== 1
    )
      break;
    const [{ init }] = statement.declarations;
    if (
      !t.isCallExpression(init) ||
      hookNameOf(init, rules) !== REACT_API.useRef
    )
      break;
    count++;
  }
  if (!count) return 0;
  for (const statement of body.node.body.slice(count)) {
    const hasHookCall = someNode(
      statement,
      node => t.isCallExpression(node) && hookNameOf(node, rules) !== null,
    );
    if (hasHookCall) return 0;
  }
  return count;
}
