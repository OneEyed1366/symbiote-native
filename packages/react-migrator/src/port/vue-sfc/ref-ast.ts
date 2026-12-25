// Shared ref-AST matchers kept apart so both Vue ref-lowering passes share one definition
import type { Expression, Node, Statement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { unwrapCasts } from '../react-shapes.ts';

export const CURRENT_PROP = 'current';

export function isIdentifierNamed(
  node: Node | undefined,
  name: string,
): boolean {
  return node !== undefined && t.isIdentifier(unwrapCasts(node), { name });
}

export function singleStatementOf(statement: Statement): Statement {
  return t.isBlockStatement(statement) && statement.body.length === 1
    ? statement.body[0]
    : statement;
}

export function memberAssignmentOf(statement: Statement): {
  object: string;
  property: string;
  right: Expression;
} | null {
  const sole = singleStatementOf(statement);
  if (
    !t.isExpressionStatement(sole) ||
    !t.isAssignmentExpression(sole.expression, { operator: '=' })
  ) {
    return null;
  }
  const { left, right } = sole.expression;
  if (
    !t.isMemberExpression(left, { computed: false }) ||
    !t.isIdentifier(left.property)
  ) {
    return null;
  }
  const obj = unwrapCasts(left.object);
  return t.isIdentifier(obj)
    ? { object: obj.name, property: left.property.name, right }
    : null;
}

function isCallbackBranch(
  statement: Statement,
  refName: string,
  valueName: string,
): boolean {
  const sole = singleStatementOf(statement);
  const callExpr = t.isExpressionStatement(sole) ? sole.expression : null;
  return (
    t.isCallExpression(callExpr) &&
    isIdentifierNamed(callExpr.callee, refName) &&
    callExpr.arguments.length === 1 &&
    isIdentifierNamed(callExpr.arguments[0], valueName)
  );
}

export function isCurrentAssignBranch(
  statement: Statement,
  refName: string,
  valueName: string,
): boolean {
  const assign = memberAssignmentOf(statement);
  return (
    assign !== null &&
    assign.object === refName &&
    assign.property === CURRENT_PROP &&
    isIdentifierNamed(assign.right, valueName)
  );
}

export function isRefDispatch(
  statement: Statement,
  refName: string,
  valueName: string,
): boolean {
  if (!t.isIfStatement(statement) || !statement.alternate) return false;
  const { test } = statement;
  const isFnCheck =
    t.isBinaryExpression(test, { operator: '===' }) &&
    t.isUnaryExpression(test.left, { operator: 'typeof' }) &&
    isIdentifierNamed(test.left.argument, refName) &&
    t.isStringLiteral(test.right, { value: 'function' });
  if (!isFnCheck) return false;
  return (
    isCallbackBranch(statement.consequent, refName, valueName) &&
    isCurrentAssignBranch(statement.alternate, refName, valueName)
  );
}

export function isNullGuardDispatch(options: {
  guard: Statement;
  dispatch: Statement;
  refName: string;
  valueName: string;
  exit: 'continue' | 'return';
}): boolean {
  const { guard, dispatch, refName, valueName, exit } = options;
  if (!t.isIfStatement(guard) || guard.alternate) return false;
  const skipsNull =
    t.isUnaryExpression(guard.test, { operator: '!' }) &&
    isIdentifierNamed(guard.test.argument, refName);
  if (!skipsNull) return false;
  const body = singleStatementOf(guard.consequent);
  const isExit =
    exit === 'continue'
      ? t.isContinueStatement(body)
      : t.isReturnStatement(body, { argument: null });
  return isExit && isRefDispatch(dispatch, refName, valueName);
}
