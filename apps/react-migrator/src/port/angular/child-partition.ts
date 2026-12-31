// Lowers `tryTemplatePartition` memos into Angular `contentChild` queries and named slots
import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  BlockStatement,
  ConditionalExpression,
  Expression,
  JSXFragment,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import {
  dropUnusedIsValidElement,
  findPartitionMemo,
  isValidElementGuard,
} from '../svelte/child-partition.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';

type IPartitionSlot = {
  local: string;
  component: string;
  query: string;
};

export type IAngularPartition = {
  name: string;
  slots: IPartitionSlot[];
  byLocal: ReadonlyMap<string, IPartitionSlot>;
  removeMemo: () => void;
};

function collectTypeMatches(
  stmt: Statement,
  typeName: string,
  childName: string,
  out: Map<string, string>,
): boolean {
  if (!t.isIfStatement(stmt)) return false;
  if (!t.isBinaryExpression(stmt.test, { operator: '===' })) return false;
  let component: string | null = null;
  if (
    t.isIdentifier(stmt.test.left, { name: typeName }) &&
    t.isIdentifier(stmt.test.right)
  ) {
    component = stmt.test.right.name;
  } else if (
    t.isIdentifier(stmt.test.right, { name: typeName }) &&
    t.isIdentifier(stmt.test.left)
  ) {
    component = stmt.test.left.name;
  }
  if (!component) return false;
  const body = t.isBlockStatement(stmt.consequent)
    ? stmt.consequent.body
    : [stmt.consequent];
  if (body.length !== 1 || !t.isExpressionStatement(body[0])) return false;
  const assign = body[0].expression;
  if (!t.isAssignmentExpression(assign, { operator: '=' })) return false;
  if (
    !t.isIdentifier(assign.left) ||
    !t.isIdentifier(assign.right, { name: childName })
  )
    return false;
  out.set(assign.left.name, component);
  return (
    !stmt.alternate ||
    collectTypeMatches(stmt.alternate, typeName, childName, out)
  );
}

function extractSlotMap(
  callback: ArrowFunctionExpression,
  react: IHookRules['react'],
): Map<string, string> | null {
  const [param] = callback.params;
  if (!t.isIdentifier(param) || !t.isBlockStatement(callback.body)) return null;
  const stmts = callback.body.body;
  if (stmts.length !== 3) return null;
  if (!isValidElementGuard(stmts[0], param.name, react)) return null;
  const typeStmt = stmts[1];
  if (!t.isVariableDeclaration(typeStmt, { kind: 'const' })) return null;
  if (typeStmt.declarations.length !== 1) return null;
  const { id, init } = typeStmt.declarations[0];
  if (!t.isIdentifier(id) || !t.isMemberExpression(init, { computed: false }))
    return null;
  const isChildType =
    t.isIdentifier(init.object, { name: param.name }) &&
    t.isIdentifier(init.property, { name: 'type' });
  if (!isChildType) return null;
  const map = new Map<string, string>();
  return collectTypeMatches(stmts[2], id.name, param.name, map) && map.size > 0
    ? map
    : null;
}

export function extractAngularChildPartition(
  body: NodePath<BlockStatement>,
  rules: IHookRules,
): IAngularPartition | null {
  for (const statement of body.get('body')) {
    const found = findPartitionMemo(statement, rules.react);
    if (!found) continue;
    const map = extractSlotMap(found.callback, rules.react);
    if (!map) return null;
    const slots: IPartitionSlot[] = [];
    const byLocal = new Map<string, IPartitionSlot>();
    for (const [local, component] of map) {
      const slot: IPartitionSlot = { local, component, query: `${local}Slot` };
      slots.push(slot);
      byLocal.set(local, slot);
    }
    const removeMemo = () => {
      statement.remove();
      body.scope.crawl();
      dropUnusedIsValidElement(body, rules);
    };
    return { name: found.id.name, slots, byLocal, removeMemo };
  }
  return null;
}

export function partitionMemberSlot(
  expr: Expression,
  partition: IAngularPartition,
): IPartitionSlot | null {
  if (!t.isMemberExpression(expr, { computed: false })) return null;
  if (!t.isIdentifier(expr.object, { name: partition.name })) return null;
  if (!t.isIdentifier(expr.property)) return null;
  return partition.byLocal.get(expr.property.name) ?? null;
}

export function partitionSlotTest(
  expr: Expression,
  partition: IAngularPartition,
): { condition: Expression; isClassTest: boolean } {
  const clone = t.cloneNode(expr, true);
  if (t.isMemberExpression(clone, { computed: false })) {
    const slot = partitionMemberSlot(clone, partition);
    if (slot) {
      return {
        condition: t.callExpression(t.identifier(slot.query), []),
        isClassTest: true,
      };
    }
  }
  if (t.isLogicalExpression(clone)) {
    const left = partitionSlotTest(clone.left, partition);
    const right = partitionSlotTest(clone.right, partition);
    clone.left = left.condition;
    clone.right = right.condition;
    return {
      condition: clone,
      isClassTest: left.isClassTest || right.isClassTest,
    };
  }
  return { condition: clone, isClassTest: false };
}

export function partitionHasAnyTest(partition: IAngularPartition): Expression {
  return partition.slots
    .map<Expression>(slot => t.callExpression(t.identifier(slot.query), []))
    .reduce((left, right) => t.logicalExpression('||', left, right));
}

export function partitionFallbackOf(
  expr: Expression,
  partition: IAngularPartition,
): { slot: IPartitionSlot; fallback: Expression } | null {
  if (!t.isConditionalExpression(expr)) return null;
  const testSlot = partitionMemberSlot(expr.test, partition);
  const thenSlot = partitionMemberSlot(expr.consequent, partition);
  if (!testSlot || !thenSlot || testSlot.local !== thenSlot.local) return null;
  return { slot: testSlot, fallback: expr.alternate };
}

export function isPartitionConditional(
  expr: Expression,
  childrenName: string | null,
): expr is ConditionalExpression & {
  consequent: JSXFragment;
  alternate: JSXFragment;
} {
  if (!childrenName || !t.isConditionalExpression(expr)) return false;
  return (
    t.isIdentifier(expr.test, { name: childrenName }) &&
    t.isJSXFragment(expr.consequent) &&
    t.isJSXFragment(expr.alternate)
  );
}
