// A function body as a block, so statements can be put in front of what it returns
import type { NodePath } from '@babel/traverse';
import type { BlockStatement, Function as IFunction } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';

export function blockBody(fn: NodePath<IFunction>): NodePath<BlockStatement> {
  const body = fn.get('body');
  if (body.isBlockStatement()) return body;
  if (!body.isExpression()) return refuse('component body shape');
  body.replaceWith(t.blockStatement([t.returnStatement(body.node)]));
  const block = fn.get('body');
  return block.isBlockStatement() ? block : refuse('component body shape');
}
