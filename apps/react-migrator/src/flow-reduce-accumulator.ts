import type { NodePath } from '@babel/traverse';
import type { CallExpression, Class, ExpressionStatement } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';
import { thisMemberName } from './this-member.ts';

function isEmptyObjectReduce(call: CallExpression): boolean {
  if (call.typeParameters) return false;
  if (!t.isMemberExpression(call.callee, { computed: false })) return false;
  if (!t.isIdentifier(call.callee.property, { name: 'reduce' })) return false;
  const initial = call.arguments[1];
  return t.isObjectExpression(initial) && initial.properties.length === 0;
}

// Kept apart so callback signature checks and reference scanning stay readable
function isDictionaryReduceCallback(callbackPath: NodePath): boolean {
  const { node } = callbackPath;
  if (!t.isArrowFunctionExpression(node) && !t.isFunctionExpression(node))
    return false;
  const [acc, key] = node.params;
  if (!t.isIdentifier(acc) || acc.typeAnnotation || !t.isIdentifier(key))
    return false;
  const refs = callbackPath.scope.getBinding(acc.name)?.referencePaths ?? [];
  const writes = refs.filter(
    ref => !ref.parentPath?.isReturnStatement({ argument: ref.node }),
  );
  return (
    writes.length > 0 &&
    writes.every(ref => {
      const parent = ref.parentPath;
      if (
        !parent?.isMemberExpression({ computed: true }) ||
        parent.node.object !== ref.node
      )
        return false;
      const assignment = parent.parentPath;
      return Boolean(
        assignment?.isAssignmentExpression({ operator: '=' }) &&
        assignment.node.left === parent.node,
      );
    })
  );
}

// Type empty `{}` accumulators without widening values to `any`
export function typeObjectKeysReduceAccumulator(
  path: NodePath<CallExpression>,
): void {
  const call = path.node;
  if (!isEmptyObjectReduce(call) || call.arguments.length !== 2) return;
  if (path.scope.getBinding('Record') || path.scope.getBinding('Object'))
    return;
  if (
    path.parentPath.isAssignmentExpression({ operator: '=' }) &&
    thisMemberName(path.parentPath.node.left)
  )
    return;
  const receiver = t.isMemberExpression(call.callee)
    ? call.callee.object
    : null;
  if (!t.isCallExpression(receiver) || receiver.arguments.length !== 1) return;
  if (t.isSpreadElement(receiver.arguments[0])) return;
  if (!t.isMemberExpression(receiver.callee, { computed: false })) return;
  if (!t.isIdentifier(receiver.callee.object, { name: 'Object' })) return;
  if (!t.isIdentifier(receiver.callee.property, { name: 'keys' })) return;
  if (!isDictionaryReduceCallback(path.get('arguments.0'))) return;
  call.typeParameters = t.tsTypeParameterInstantiation([
    t.tsTypeReference(
      t.identifier('Record'),
      t.tsTypeParameterInstantiation([
        t.tsStringKeyword(),
        t.tsUnknownKeyword(),
      ]),
    ),
  ]);
}

export function typeReduceAccumulator(
  node: Class,
  statement: ExpressionStatement,
): void {
  const assignment = statement.expression;
  if (!t.isAssignmentExpression(assignment, { operator: '=' })) return;
  const name = thisMemberName(assignment.left);
  const call = assignment.right;
  if (!name || !t.isCallExpression(call) || !isEmptyObjectReduce(call)) return;
  const field = node.body.body.find(
    member => t.isClassProperty(member) && t.isIdentifier(member.key, { name }),
  );
  if (!t.isClassProperty(field) || !t.isTSTypeAnnotation(field.typeAnnotation))
    return;
  const type = field.typeAnnotation.typeAnnotation;
  if (!t.isTSTypeLiteral(type) || !type.members.some(t.isTSIndexSignature))
    return;
  call.typeParameters = t.tsTypeParameterInstantiation([
    t.cloneNode(type, true),
  ]);
}
