// A required-key checker need not receive children when its key list excludes them
import type { Binding, NodePath } from '@babel/traverse';
import type { FunctionDeclaration } from '@babel/types';
import {
  babelTypes as t,
  resolveModule,
  someNode,
} from '../../source-graph.ts';
import { CHILDREN } from '../factory-children-helpers.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';
import { programOf } from '../vue-sfc/statement-forms.ts';

// Keep the loop binding check apart so `readsOnlyListedKeys` can verify each props read
function loopKey(keysBinding: Binding): Binding | null {
  if (keysBinding.referencePaths.length !== 1) return null;
  const keysRef = keysBinding.referencePaths[0];
  const loop = keysRef.parentPath;
  if (!loop?.isForOfStatement() || loop.node.right !== keysRef.node)
    return null;
  const left = loop.node.left;
  if (!t.isVariableDeclaration(left) || left.declarations.length !== 1)
    return null;
  const key = left.declarations[0].id;
  if (!t.isIdentifier(key)) return null;
  const binding = loop.scope.getBinding(key.name);
  return binding?.constant ? binding : null;
}
function readsOnlyListedKeys(fn: NodePath<FunctionDeclaration>): boolean {
  const [, props, keys] = fn.node.params;
  if (!t.isIdentifier(props) || !t.isIdentifier(keys)) return false;
  if (
    someNode(
      fn.node.body,
      node =>
        t.isIdentifier(node, { name: 'arguments' }) ||
        t.isIdentifier(node, { name: 'eval' }),
    )
  )
    return false;
  const propsBinding = fn.scope.getBinding(props.name);
  const keysBinding = fn.scope.getBinding(keys.name);
  if (!propsBinding?.constant || !keysBinding?.constant) return false;
  const keyBinding = loopKey(keysBinding);
  if (!keyBinding) return false;
  return propsBinding.referencePaths.every(ref => {
    const member = ref.parentPath;
    if (!member?.isMemberExpression({ computed: true })) return false;
    const name = keyBinding.identifier.name;
    if (
      member.node.object !== ref.node ||
      !t.isIdentifier(member.node.property, { name })
    )
      return false;
    return ref.scope.getBinding(name) === keyBinding;
  });
}
function importedChecker(
  object: NodePath,
  input: ITsxComponentInput,
): string | null {
  const call = object.parentPath;
  if (!call?.isCallExpression() || call.node.arguments[1] !== object.node)
    return null;
  const { callee, arguments: args } = call.node;
  if (!t.isIdentifier(callee) || !t.isArrayExpression(args[2])) return null;
  if (
    !args[2].elements.every(
      item => t.isStringLiteral(item) && item.value !== CHILDREN,
    )
  )
    return null;
  const binding = call.scope.getBinding(callee.name);
  if (!binding?.path.isImportDefaultSpecifier()) return null;
  const declaration = binding.path.parentPath;
  if (!declaration.isImportDeclaration()) return null;
  return resolveModule(input.file, declaration.node.source.value) ?? null;
}
export function requiredCheckIgnoresChildren(
  object: NodePath,
  input: ITsxComponentInput,
): boolean {
  const file = importedChecker(object, input);
  if (!file) return false;
  const program = programOf(input.readFile(file));
  for (const statement of program.get('body')) {
    if (!statement.isExportDefaultDeclaration()) continue;
    const fn = statement.get('declaration');
    if (fn.isFunctionDeclaration()) return readsOnlyListedKeys(fn);
  }
  return false;
}
