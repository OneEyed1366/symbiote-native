import type { NodePath } from '@babel/traverse';
import type {
  BinaryExpression,
  Expression,
  Node,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { isHookName } from './react-shapes.ts';

function isPureOperand(node: Node | undefined): boolean {
  switch (node?.type) {
    case 'Identifier':
    case 'StringLiteral':
    case 'NumericLiteral':
    case 'BooleanLiteral':
    case 'NullLiteral':
      return true;
    case 'UnaryExpression':
      return node.operator === 'typeof' && isPureOperand(node.argument);
    case 'MemberExpression':
    case 'OptionalMemberExpression':
      return (
        isPureOperand(node.object) &&
        (!node.computed || isPureOperand(node.property))
      );
    default:
      return false;
  }
}

function isTypeofCheck(node: BinaryExpression): boolean {
  if (!['===', '!==', '==', '!='].includes(node.operator)) return false;
  const isTypeof = (part: Node): boolean =>
    t.isUnaryExpression(part, { operator: 'typeof' });
  return isTypeof(node.left) || isTypeof(node.right);
}

function isTypeGuardInit(node: Node): boolean {
  if (t.isLogicalExpression(node))
    return isTypeGuardInit(node.left) && isTypeGuardInit(node.right);
  if (t.isUnaryExpression(node, { operator: '!' }))
    return isTypeGuardInit(node.argument);
  if (!t.isBinaryExpression(node)) return false;
  if (node.operator !== 'instanceof' && !isTypeofCheck(node)) return false;
  return isPureOperand(node.left) && isPureOperand(node.right);
}

function isHookArgument(path: NodePath): boolean {
  return (
    path.findParent(
      parent =>
        parent.isCallExpression() &&
        t.isIdentifier(parent.node.callee) &&
        isHookName(parent.node.callee.name),
    ) !== null
  );
}

// Vue templates look up `Function` on the instance, so inline `typeof` instead
function withoutInstanceofFunction(
  node: Expression,
  hasBinding: (name: string) => boolean,
): Expression {
  if (t.isLogicalExpression(node)) {
    const left = withoutInstanceofFunction(node.left, hasBinding);
    const right = withoutInstanceofFunction(node.right, hasBinding);
    return t.logicalExpression(node.operator, left, right);
  }
  if (t.isUnaryExpression(node, { operator: '!' })) {
    const inner = withoutInstanceofFunction(node.argument, hasBinding);
    return t.unaryExpression('!', inner, true);
  }
  if (!t.isBinaryExpression(node, { operator: 'instanceof' }))
    return t.cloneNode(node, true);
  if (!t.isIdentifier(node.right, { name: 'Function' }))
    return t.cloneNode(node, true);
  if (!t.isExpression(node.left) || hasBinding('Function'))
    return t.cloneNode(node, true);
  const argument = t.unaryExpression(
    'typeof',
    t.cloneNode(node.left, true),
    true,
  );
  return t.binaryExpression('===', argument, t.stringLiteral('function'));
}

function hasOnlyInlineSafeReads(
  declarator: NodePath<VariableDeclarator>,
  name: string,
): boolean {
  const ownerFn = declarator.getFunctionParent();
  const references = declarator.scope.getBinding(name)?.referencePaths ?? [];
  return references.every(reference => {
    if (reference.getFunctionParent() !== ownerFn) return true;
    if (isHookArgument(reference)) return true;
    return (
      reference.findParent(
        parent =>
          parent.isJSXExpressionContainer() || parent.isJSXSpreadAttribute(),
      ) !== null
    );
  });
}

// Inlines a pure guard TS narrows, only where reads are callbacks, hook args or JSX
export function inlineGuardLocal(
  declarator: NodePath<VariableDeclarator>,
): boolean {
  const { id, init } = declarator.node;
  if (!t.isIdentifier(id) || !t.isExpression(init)) return false;
  if (!isTypeGuardInit(init)) return false;
  const binding = declarator.scope.getBinding(id.name);
  if (!binding || binding.constantViolations.length > 0) return false;
  if (!hasOnlyInlineSafeReads(declarator, id.name)) return false;
  const hasBinding = (name: string): boolean =>
    Boolean(declarator.scope.getBinding(name));
  const inlined = withoutInstanceofFunction(init, hasBinding);
  for (const reference of binding.referencePaths)
    reference.replaceWith(t.cloneNode(inlined, true));
  const statement = declarator.parentPath;
  declarator.remove();
  if (
    statement?.isVariableDeclaration() &&
    statement.node.declarations.length === 0
  )
    statement.remove();
  return true;
}
