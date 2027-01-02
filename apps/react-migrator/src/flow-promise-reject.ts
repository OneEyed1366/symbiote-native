import type { NodePath } from '@babel/traverse';
import type { VariableDeclarator } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';

function isCapturedRejectWrite(
  write: NodePath<import('@babel/types').AssignmentExpression>,
  declarationBlock: NodePath,
): boolean {
  const executor = write.getFunctionParent();
  if (!executor?.isArrowFunctionExpression() || executor.node.async)
    return false;
  const reject = executor.node.params[1];
  if (!t.isIdentifier(reject) || reject.typeAnnotation) return false;
  if (!t.isIdentifier(write.node.right, { name: reject.name })) return false;
  const { body } = executor.node;
  if (!t.isBlockStatement(body)) return false;
  const first = body.body[0];
  if (!t.isExpressionStatement(first) || first.expression !== write.node)
    return false;
  const creation = executor.parentPath;
  if (!creation.isNewExpression()) return false;
  if (creation.node.arguments[0] !== executor.node) return false;
  if (!t.isIdentifier(creation.node.callee, { name: 'Promise' })) return false;
  if (creation.scope.getBinding('Promise')) return false;
  return creation.getStatementParent()?.parentPath === declarationBlock;
}

export function typeCapturedReject(path: NodePath<VariableDeclarator>): void {
  const { id, init } = path.node;
  const owner = path.getFunctionParent();
  if (init || !owner) return;
  if (!t.isIdentifier(id) || id.typeAnnotation) return;
  const binding = path.scope.getBinding(id.name);
  if (binding?.constantViolations.length !== 1) return;
  if (binding.referencePaths.some(ref => ref.getFunctionParent() === owner))
    return;
  const [write] = binding.constantViolations;
  const declarationBlock = path.parentPath.parentPath;
  if (!declarationBlock || !write.isAssignmentExpression({ operator: '=' }))
    return;
  if (!t.isIdentifier(write.node.left, { name: id.name })) return;
  if (!isCapturedRejectWrite(write, declarationBlock)) return;
  const reason = t.identifier('reason');
  reason.optional = true;
  reason.typeAnnotation = t.tsTypeAnnotation(t.tsUnknownKeyword());
  id.typeAnnotation = t.tsTypeAnnotation(
    t.tsFunctionType(null, [reason], t.tsTypeAnnotation(t.tsVoidKeyword())),
  );
}
