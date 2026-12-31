// Side effects inside a guard that returns markup move into an effect so the branch itself folds
import type { NodePath } from '@babel/traverse';
import type {
  Expression,
  Function as IFunction,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { namesIn } from './memo-deps.ts';
import { effectOn } from './render-checks.ts';

type IGuardBranch = {
  test: Expression;
  effects: Statement[];
  value: Expression;
};

const stepStatements = (node: Statement): Statement[] =>
  t.isBlockStatement(node) ? node.body : [node];

function isEffectExpression(expression: Expression): boolean {
  return t.isCallExpression(expression) || t.isAssignmentExpression(expression);
}

function isEffectBlock(node: Statement): boolean {
  return stepStatements(node).every(isEffectStatement);
}

function isEffectStatement(statement: Statement): boolean {
  if (t.isExpressionStatement(statement))
    return isEffectExpression(statement.expression);
  if (!t.isIfStatement(statement)) return false;
  const isAltOk =
    statement.alternate == null || isEffectBlock(statement.alternate);
  return isEffectBlock(statement.consequent) && isAltOk;
}

function returnedMarkup(statement: Statement): Expression | null {
  if (!t.isReturnStatement(statement)) return null;
  const arg = statement.argument;
  if (arg === null) return null;
  if (t.isNullLiteral(arg) || t.isJSXElement(arg) || t.isJSXFragment(arg))
    return arg;
  return null;
}

function guardBranch(statement: Statement): IGuardBranch | null {
  if (!t.isIfStatement(statement) || statement.alternate !== null) return null;
  const steps = stepStatements(statement.consequent);
  const last = steps.at(-1);
  if (last === undefined) return null;
  const value = returnedMarkup(last);
  if (value === null) return null;
  const effects = steps.slice(0, -1);
  if (!effects.every(isEffectStatement)) return null;
  return { test: statement.test, effects, value };
}

function firstEffectfulGuard(
  statements: Statement[],
): { index: number; branch: IGuardBranch } | null {
  for (const [index, statement] of statements.entries()) {
    const branch = guardBranch(statement);
    if (branch === null || branch.effects.length === 0) continue;
    return { index, branch };
  }
  return null;
}

export function hoistGuardEffects(
  fn: NodePath<IFunction>,
  statements: Statement[],
  react: Map<string, string>,
): Statement[] {
  const found = firstEffectfulGuard(statements);
  if (found === null) return statements;
  const { index, branch } = found;
  const test = t.cloneNode(branch.test, true);
  const logged = t.ifStatement(test, t.blockStatement(branch.effects));
  const names = new Set<string>(namesIn(branch.test));
  for (const step of branch.effects)
    for (const name of namesIn(step)) names.add(name);
  const deps = [...names].filter(name => fn.scope.hasOwnBinding(name));
  const effect = effectOn(logged, deps, react);
  const value = t.cloneNode(branch.value, true);
  const pure = t.ifStatement(
    t.cloneNode(branch.test, true),
    t.returnStatement(value),
  );
  return [
    ...statements.slice(0, index),
    effect,
    pure,
    ...statements.slice(index + 1),
  ];
}
