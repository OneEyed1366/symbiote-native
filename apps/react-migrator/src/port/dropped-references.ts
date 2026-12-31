// A refused declaration is gone, so what only names it goes too: an export or a static
import type { NodePath } from '@babel/traverse';
import type { Statement } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { PORT_STATUS } from './ledger.ts';
import type { IPortEntry } from './ledger.ts';

export function dropDangling(
  statement: NodePath<Statement>,
  entries: IPortEntry[],
): boolean {
  const refused = new Set(
    entries
      .filter(each => each.status === PORT_STATUS.refused)
      .map(each => each.name),
  );
  const { node } = statement;
  if (t.isExportNamedDeclaration(node) && node.specifiers.length > 0) {
    node.specifiers = node.specifiers.filter(
      each => !t.isExportSpecifier(each) || !refused.has(each.local.name),
    );
    if (node.specifiers.length > 0) return false;
    statement.remove();
    return true;
  }
  const assigned = t.isExpressionStatement(node) ? node.expression : null;
  const target = t.isAssignmentExpression(assigned) ? assigned.left : null;
  const owner = t.isMemberExpression(target) ? target.object : null;
  const named = t.isExportDefaultDeclaration(node) ? node.declaration : owner;
  if (!t.isIdentifier(named) || !refused.has(named.name)) return false;
  statement.remove();
  return true;
}
