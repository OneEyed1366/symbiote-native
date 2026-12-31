import type { NodePath } from '@babel/traverse';
import type { TSType, VariableDeclarator } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';
import { lookupType } from './flow-local-inference.ts';

function isNumberValue(arg: NodePath): boolean {
  if (arg.isNumericLiteral()) return true;
  if (arg.isBinaryExpression()) {
    const { operator } = arg.node;
    if (operator === '+' || operator === '-') {
      return isNumberValue(arg.get('left')) && isNumberValue(arg.get('right'));
    }
    return (
      (operator === '>>' || operator === '&') && isNumberValue(arg.get('right'))
    );
  }
  if (!arg.isIdentifier()) return false;
  const binding = arg.scope.getBinding(arg.node.name);
  if (!binding?.path.isIdentifier() || !binding.path.parentPath.isFunction())
    return false;
  const annotation = binding.identifier.typeAnnotation;
  return (
    t.isTypeAnnotation(annotation) &&
    t.isNumberTypeAnnotation(annotation.typeAnnotation)
  );
}

function pushesNumberValue(ref: NodePath): boolean {
  const member = ref.parentPath;
  if (
    !member?.isMemberExpression() ||
    member.node.object !== ref.node ||
    member.node.computed
  )
    return false;
  if (!t.isIdentifier(member.node.property, { name: 'push' })) return false;
  const call = member.parentPath;
  if (!call.isCallExpression() || call.node.callee !== member.node)
    return false;
  const args = call.get('arguments');
  return args.length > 0 && args.every(isNumberValue);
}

function pushedFactoryType(ref: NodePath): TSType | null {
  const member = ref.parentPath;
  if (
    !member?.isMemberExpression() ||
    member.node.object !== ref.node ||
    member.node.computed
  )
    return null;
  if (!t.isIdentifier(member.node.property, { name: 'push' })) return null;
  const call = member.parentPath;
  if (!call.isCallExpression() || call.node.callee !== member.node) return null;
  if (call.node.arguments.length !== 1) return null;
  const [arg] = call.node.arguments;
  if (!t.isCallExpression(arg) || !t.isExpression(arg.callee)) return null;
  if (call.scope.getBinding('ReturnType')) return null;
  return lookupType(call, arg, undefined, {
    allowArgs: true,
    followLocal: true,
  });
}

export function typeFlowArray(path: NodePath<VariableDeclarator>): void {
  const { id, init } = path.node;
  if (!t.isIdentifier(id) || id.typeAnnotation) return;
  if (!t.isArrayExpression(init) || init.elements.length) return;
  const binding = path.scope.getBinding(id.name);
  if (!binding?.constant) return;
  const owner = path.getFunctionParent();
  const capturedWrites = binding.referencePaths.filter(
    ref => ref.getFunctionParent() !== owner,
  );
  if (capturedWrites.some(pushesNumberValue)) {
    id.typeAnnotation = t.tsTypeAnnotation(t.tsArrayType(t.tsNumberKeyword()));
    return;
  }
  for (const ref of capturedWrites) {
    const elementType = pushedFactoryType(ref);
    if (elementType) {
      id.typeAnnotation = t.tsTypeAnnotation(t.tsArrayType(elementType));
      return;
    }
  }
}
