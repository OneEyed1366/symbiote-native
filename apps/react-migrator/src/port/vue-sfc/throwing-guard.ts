// A top-level `if (x == null) throw ...` guard narrows `x` into a memo so closures keep the type
import type { NodePath } from '@babel/traverse';
import type { Statement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { REACT_API } from '../react-shapes.ts';
import { replaceReference } from './element-reads.ts';

function guardedNullName(statement: NodePath<Statement>): string | null {
  if (!statement.isIfStatement() || statement.node.alternate !== null)
    return null;
  const { consequent, test } = statement.node;
  const steps = t.isBlockStatement(consequent) ? consequent.body : [consequent];
  if (steps.length !== 1 || !t.isThrowStatement(steps[0])) return null;
  if (
    !t.isBinaryExpression(test) ||
    !t.isIdentifier(test.left) ||
    (test.operator !== '==' && test.operator !== '===')
  )
    return null;
  if (t.isNullLiteral(test.right)) return test.left.name;
  return test.operator === '===' &&
    t.isIdentifier(test.right, { name: 'undefined' })
    ? test.left.name
    : null;
}

export function narrowThrowingGuard(
  statement: NodePath<Statement>,
  react: Map<string, string>,
): boolean {
  const name = guardedNullName(statement);
  if (name === null || !statement.isIfStatement()) return false;
  const scope = statement.parentPath.scope;
  const binding = scope.getBinding(name);
  const start = statement.node.start;
  if (!binding?.constant || start == null) return false;
  const end = statement.node.end ?? start;
  const after = binding.referencePaths.filter(
    ref => ref.node.start != null && ref.node.start > end,
  );
  if (after.length === 0) return false;
  const narrowed = scope.generateUid(name);
  react.set(REACT_API.useMemo, REACT_API.useMemo);
  const decl = t.variableDeclaration('const', [
    t.variableDeclarator(
      t.identifier(narrowed),
      t.callExpression(t.identifier(REACT_API.useMemo), [
        t.arrowFunctionExpression(
          [],
          t.blockStatement([
            t.cloneNode(statement.node, true),
            t.returnStatement(t.identifier(name)),
          ]),
        ),
        t.arrayExpression([t.identifier(name)]),
      ]),
    ),
  ]);
  for (const ref of after) replaceReference(ref, t.identifier(narrowed));
  statement.replaceWith(decl);
  statement.skip();
  return true;
}
