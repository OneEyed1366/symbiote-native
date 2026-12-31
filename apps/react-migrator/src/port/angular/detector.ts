import type { NodePath } from '@babel/traverse';
import type { MemberExpression } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { CHILDREN_PROP } from '../vue-sfc/whole-props.ts';

function forOfSourceOfKey(member: NodePath<MemberExpression>): NodePath | null {
  const { property } = member.node;
  if (!t.isIdentifier(property)) return null;
  const key = member.scope.getBinding(property.name);
  if (!key?.constant || !key.path.isVariableDeclarator()) return null;
  const declaration = key.path.parentPath;
  const loop = declaration.parentPath;
  if (!declaration.isVariableDeclaration({ kind: 'const' })) return null;
  if (!loop?.isForOfStatement() || loop.node.left !== declaration.node)
    return null;
  return t.isIdentifier(key.path.node.id) ? loop.get('right') : null;
}

export function readsNonChildKey(reference: NodePath): boolean {
  const member = reference.parentPath;
  if (!member?.isMemberExpression({ computed: true })) return false;
  if (member.node.object !== reference.node) return false;
  const list = forOfSourceOfKey(member);
  if (!list?.isIdentifier()) return false;
  const binding = list.scope.getBinding(list.node.name);
  if (!binding?.constant || !binding.path.isVariableDeclarator()) return false;
  // A second use could mutate even a `const` array
  if (
    binding.referencePaths.length !== 1 ||
    !t.isIdentifier(binding.path.node.id)
  )
    return false;
  const { init } = binding.path.node;
  return (
    t.isArrayExpression(init) &&
    init.elements.every(
      item => t.isStringLiteral(item) && item.value !== CHILDREN_PROP,
    )
  );
}
