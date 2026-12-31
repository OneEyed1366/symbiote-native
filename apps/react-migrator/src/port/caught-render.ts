// A render that parses in a `try` and draws a fallback in its `catch` becomes a memo that keeps
// what threw, and an early return of the fallback, which the targets already port
import type { NodePath } from '@babel/traverse';
import type {
  CatchClause,
  Expression,
  Function as IFunction,
  ReturnStatement,
  Statement,
  TSType,
  TryStatement,
  VariableDeclaration,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { refuse } from './ledger.ts';
import { REACT_API, reactCallName } from './react-shapes.ts';

const FAILURE = 'failure';
const ERROR = 'error';

// What the `try` holds: one memo, then the element it draws
type IGuarded = {
  declaration: VariableDeclaration;
  memo: Expression;
  returned: ReturnStatement;
};

function guardedParts(
  statement: TryStatement,
  react: Map<string, string>,
): IGuarded | null {
  const [declaration, returned, ...rest] = statement.block.body;
  if (statement.finalizer !== null || rest.length > 0) return null;
  if (!t.isVariableDeclaration(declaration) || !t.isReturnStatement(returned))
    return null;
  const [only, ...others] = declaration.declarations;
  const memo = only?.init;
  if (others.length > 0 || !t.isCallExpression(memo)) return null;
  return reactCallName(memo, react) === REACT_API.useMemo
    ? { declaration, memo, returned }
    : null;
}

// `() => body` as the value it gives, a block as the call of itself
function valueOf(compute: Expression): Expression {
  if (
    !t.isArrowFunctionExpression(compute) &&
    !t.isFunctionExpression(compute)
  ) {
    return t.callExpression(compute, []);
  }
  return t.isBlockStatement(compute.body)
    ? t.callExpression(t.arrowFunctionExpression([], compute.body), [])
    : compute.body;
}

// `[value, null]` where it computed, `[null, { error }]` where it threw
function attemptOf(memo: IGuarded['memo'], thrown: string): Expression {
  if (!t.isCallExpression(memo))
    return refuse('a try around something other than a memo');
  const [compute] = memo.arguments;
  if (!t.isExpression(compute))
    return refuse('a try around a memo with no function');
  const computed = t.blockStatement([
    t.returnStatement(t.arrayExpression([valueOf(compute), t.nullLiteral()])),
  ]);
  const property = t.objectProperty(t.identifier(ERROR), t.identifier(thrown));
  const failed = t.blockStatement([
    t.returnStatement(
      t.arrayExpression([t.nullLiteral(), t.objectExpression([property])]),
    ),
  ]);
  const attempt = t.tryStatement(
    computed,
    t.catchClause(t.identifier(thrown), failed),
  );
  return t.arrowFunctionExpression([], t.blockStatement([attempt]));
}

// `[T, { error: unknown } | null]`, the type the memo is given to hold the outcome
function outcomeType(valueType: TSType): TSType {
  const error = t.tsPropertySignature(
    t.identifier(ERROR),
    t.tsTypeAnnotation(t.tsUnknownKeyword()),
  );
  const failure = t.tsUnionType([t.tsTypeLiteral([error]), t.tsNullKeyword()]);
  return t.tsTupleType([valueType, failure]);
}

function memoOutcome(guarded: IGuarded, catchParam: string): Statement {
  const { declaration, memo } = guarded;
  if (!t.isCallExpression(memo))
    return refuse('a try around something other than a memo');
  const [declarator] = declaration.declarations;
  const [valueType] = memo.typeParameters?.params ?? [];
  if (valueType === undefined)
    return refuse('a try around a memo with no type argument');
  const [compute, deps] = memo.arguments;
  if (!deps || !compute)
    return refuse('a try around a memo with no dependencies');
  const call = t.callExpression(memo.callee, [
    attemptOf(memo, catchParam),
    deps,
  ]);
  call.typeParameters = t.tsTypeParameterInstantiation([
    outcomeType(valueType),
  ]);
  if (!t.isIdentifier(declarator?.id))
    return refuse('a try around a memo that is taken apart');
  const pattern = t.arrayPattern([declarator.id, t.identifier(FAILURE)]);
  return t.variableDeclaration('const', [t.variableDeclarator(pattern, call)]);
}

const hasFailed = (): Expression =>
  t.binaryExpression('!==', t.identifier(FAILURE), t.nullLiteral());

// What the `catch` did besides drawing, run once for each failure with its error in scope
function reportCaught(
  steps: Statement[],
  name: string,
  react: Map<string, string>,
): Statement[] {
  if (steps.length === 0) return [];
  const read = t.memberExpression(t.identifier(FAILURE), t.identifier(ERROR));
  const bound = t.variableDeclaration('const', [
    t.variableDeclarator(t.identifier(name), read),
  ]);
  const body = t.blockStatement([
    t.ifStatement(hasFailed(), t.blockStatement([bound, ...steps])),
  ]);
  react.set(REACT_API.useEffect, REACT_API.useEffect);
  const deps = t.arrayExpression([t.identifier(FAILURE)]);
  const call = t.callExpression(t.identifier(REACT_API.useEffect), [
    t.arrowFunctionExpression([], body),
    deps,
  ]);
  return [t.expressionStatement(call)];
}

// The failure's effect, then the fallback drawn in place of the rest
function failedBranch(
  handler: CatchClause,
  name: string,
  react: Map<string, string>,
): Statement[] {
  const last = handler.body.body.at(-1);
  if (!t.isReturnStatement(last)) return refuse('a catch that draws nothing');
  const effect = reportCaught(handler.body.body.slice(0, -1), name, react);
  return [...effect, t.ifStatement(hasFailed(), last)];
}

export function lowerCaughtRender(
  fn: NodePath<IFunction>,
  react: Map<string, string>,
): void {
  const { body } = fn.node;
  if (!t.isBlockStatement(body)) return;
  const last = body.body.at(-1);
  const handler = t.isTryStatement(last) ? last.handler : null;
  if (!t.isTryStatement(last) || !handler || !t.isIdentifier(handler.param))
    return;
  const guarded = guardedParts(last, react);
  if (guarded === null) return;
  const { name } = handler.param;
  const failed = failedBranch(handler, name, react);
  body.body.splice(
    -1,
    1,
    memoOutcome(guarded, name),
    ...failed,
    guarded.returned,
  );
}
