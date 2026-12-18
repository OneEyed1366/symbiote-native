// `if (a) return A; return B` at the end of a render as conditional siblings, which a template says
import type { NodePath } from '@babel/traverse';
import type {
  Expression,
  Function as IFunction,
  JSXExpressionContainer,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { REACT_API, isFunctionValue } from '../react-shapes.ts';
import { namesIn } from './memo-deps.ts';
import { effectOn } from './render-checks.ts';

type IBranch = { test: Expression | null; value: Expression };

// What a template draws as a branch, as a set so `branchesOf` stays readable
const DRAWABLE: ReadonlySet<Expression['type']> = new Set([
  'JSXElement',
  'JSXFragment',
  'NullLiteral',
  'Identifier',
]);

// A held node as it is, or `held ?? null`
const isDrawable = (value: Expression): boolean =>
  DRAWABLE.has(value.type) ||
  (t.isLogicalExpression(value, { operator: '??' }) &&
    t.isIdentifier(value.left) &&
    t.isNullLiteral(value.right));

// The branches of a tail that only returns markup or null, else null
function branchesOf(statements: Statement[]): IBranch[] | null {
  const [first, ...rest] = statements;
  if (t.isBlockStatement(first))
    return rest.length === 0 ? branchesOf(first.body) : null;
  if (t.isReturnStatement(first)) {
    const value = first.argument ?? t.nullLiteral();
    return rest.length === 0 && isDrawable(value)
      ? [{ test: null, value }]
      : null;
  }
  if (!t.isIfStatement(first) || (first.alternate && rest.length > 0))
    return null;
  const taken = branchesOf([first.consequent]);
  const others = branchesOf(first.alternate ? [first.alternate] : rest);
  if (taken?.length !== 1 || others === null) return null;
  return [{ test: first.test, value: taken[0].value }, ...others];
}

// Each branch draws when no earlier test held and its own does
function siblingsOf(branches: IBranch[]): JSXExpressionContainer[] {
  const ruledOut: Expression[] = [];
  return branches.flatMap(({ test, value }) => {
    const conditions = test ? [...ruledOut, test] : [...ruledOut];
    if (test) {
      const isNegation = t.isUnaryExpression(test, { operator: '!' });
      ruledOut.push(isNegation ? test.argument : t.unaryExpression('!', test));
    }
    if (t.isNullLiteral(value)) return [];
    const all = conditions
      .map(each => t.cloneNode(each))
      .reduce((left, right) => t.logicalExpression('&&', left, right));
    return [
      t.jsxExpressionContainer(
        t.conditionalExpression(all, value, t.nullLiteral()),
      ),
    ];
  });
}

// What `if (a) { console.warn(b); return null; }` logs, null for any statement but such a guard
export function guardLogs(statement: Statement): Statement[] | null {
  if (!t.isIfStatement(statement) || statement.alternate) return null;
  const { consequent } = statement;
  const inside = t.isBlockStatement(consequent)
    ? consequent.body
    : [consequent];
  const last = inside.at(-1);
  if (!t.isReturnStatement(last) || !t.isNullLiteral(last.argument))
    return null;
  const logs = inside.slice(0, -1);
  const isLogging = logs.every(
    each =>
      t.isExpressionStatement(each) &&
      t.isCallExpression(each.expression) &&
      t.isMemberExpression(each.expression.callee) &&
      t.isIdentifier(each.expression.callee.object, { name: 'console' }),
  );
  return isLogging ? logs : null;
}

// Marks the getter of a value that may only run where it is read
export const GUARDED_GETTER = 'isBehindGuard';

// A `const` behind a guard turns lazy and repeats it, so `tsc` keeps what the guard narrowed
function lazily(
  step: Statement,
  test: Expression,
  react: Map<string, string>,
): Statement {
  if (!t.isVariableDeclaration(step)) return step;
  const [{ id, init }] = step.declarations;
  if (!t.isIdentifier(id) || !init || isFunctionValue(init)) return step;
  const error = t.newExpression(t.identifier('Error'), [
    t.stringLiteral('read behind its guard'),
  ]);
  const repeated = t.ifStatement(t.cloneNode(test), t.throwStatement(error));
  const getter = t.arrowFunctionExpression(
    [],
    t.blockStatement([repeated, t.returnStatement(init)]),
  );
  getter.extra = { [GUARDED_GETTER]: true };
  getter.returnType = t.isTSTypeAnnotation(id.typeAnnotation)
    ? id.typeAnnotation
    : null;
  react.set(REACT_API.useMemo, REACT_API.useMemo);
  const memo = t.callExpression(t.identifier(REACT_API.useMemo), [getter]);
  return t.variableDeclaration('const', [
    t.variableDeclarator(t.identifier(id.name), memo),
  ]);
}

// A member of what the module holds waits for no guard, and stays usable as a JSX tag
function readsModule(step: Statement, fn: NodePath<IFunction>): boolean {
  if (!t.isVariableDeclaration(step)) return false;
  let value = step.declarations[0].init;
  while (t.isMemberExpression(value) && !value.computed) value = value.object;
  return t.isIdentifier(value) && !fn.scope.hasOwnBinding(value.name);
}

// В `{...data}` допустим `undefined`, поэтому проверяем его только при чтении `data.field`
function guardSpreadReads(step: Statement, fn: NodePath<IFunction>): void {
  if (!t.isVariableDeclaration(step)) return;
  const [{ id, init }] = step.declarations;
  if (!t.isIdentifier(id) || !t.isCallExpression(init)) return;
  const uses = fn.scope.getBinding(id.name)?.referencePaths ?? [];
  if (!uses.some(use => use.parentPath?.isJSXSpreadAttribute())) return;
  for (const use of uses) {
    const member = use.parentPath;
    if (
      !member?.isMemberExpression({ computed: false }) ||
      member.node.object !== use.node
    )
      continue;
    const condition = member.parentPath;
    if (
      !condition.isLogicalExpression({ operator: '&&' }) ||
      condition.node.right !== member.node
    )
      continue;
    const error = t.newExpression(t.identifier('TypeError'), [
      t.stringLiteral(`Cannot read properties of ${id.name}`),
    ]);
    const fail = t.arrowFunctionExpression(
      [],
      t.blockStatement([t.throwStatement(error)]),
    );
    use.replaceWith(
      t.logicalExpression(
        '??',
        t.identifier(id.name),
        t.callExpression(fail, []),
      ),
    );
  }
}

// The first guard moves below the declarations after it, its logging into an effect on what it
// reads. Left alone unless what follows then folds
function sinkGuard(
  fn: NodePath<IFunction>,
  statements: Statement[],
  react: Map<string, string>,
): Statement[] {
  const at = statements.findIndex(each => guardLogs(each) !== null);
  const guard = statements[at];
  if (!t.isIfStatement(guard)) return statements;
  const logs = guardLogs(guard) ?? [];
  const after = statements.slice(at + 1);
  // What may stand above the guard: a function, or a `const` of one name
  const stop = after.findIndex(
    each =>
      !t.isFunctionDeclaration(each) &&
      !(
        t.isVariableDeclaration(each, { kind: 'const' }) &&
        each.declarations.length === 1 &&
        t.isIdentifier(each.declarations[0].id)
      ),
  );
  const tail = after.slice(stop);
  if (
    stop < 0 ||
    (logs.length === 0 && stop === 0) ||
    branchesOf(tail) === null
  ) {
    return statements;
  }
  const names = [...namesIn(guard)].filter(name =>
    fn.scope.hasOwnBinding(name),
  );
  const logged = t.ifStatement(t.cloneNode(guard.test), t.blockStatement(logs));
  const effects = logs.length > 0 ? [effectOn(logged, names, react)] : [];
  const guarded = after.slice(0, stop);
  for (const step of guarded) guardSpreadReads(step, fn);
  const steps = guarded.map(each =>
    readsModule(each, fn) ? each : lazily(each, guard.test, react),
  );
  const plain = t.ifStatement(guard.test, t.returnStatement(t.nullLiteral()));
  return [...statements.slice(0, at), ...effects, ...steps, plain, ...tail];
}

export function foldEarlyReturns(
  fn: NodePath<IFunction>,
  react: Map<string, string>,
): void {
  const { body } = fn.node;
  if (!t.isBlockStatement(body)) return;
  const statements = sinkGuard(fn, body.body, react);
  body.body = statements;
  for (const [at, statement] of statements.entries()) {
    if (!t.isIfStatement(statement)) continue;
    const branches = branchesOf(statements.slice(at));
    if (branches === null) continue;
    const { test, value } = branches[0];
    const skipsMissingInput =
      t.isNullLiteral(value) &&
      t.isBinaryExpression(test, { operator: '==' }) &&
      t.isNullLiteral(test.right);
    if (skipsMissingInput && t.isIdentifier(test.left)) {
      fn.node.extra = { ...fn.node.extra, nullGuardedInput: test.left.name };
    }
    const open = t.jsxOpeningFragment();
    const fragment = t.jsxFragment(
      open,
      t.jsxClosingFragment(),
      siblingsOf(branches),
    );
    body.body = [...statements.slice(0, at), t.returnStatement(fragment)];
    fn.scope.crawl();
    return;
  }
}
