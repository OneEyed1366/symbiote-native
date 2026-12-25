import type { BlockStatement, Statement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { isFunctionValue, unwrapCasts } from '../react-shapes.ts';

function binding(step: Statement | undefined) {
  if (!t.isVariableDeclaration(step, { kind: 'const' })) return null;
  const [first] = step.declarations;
  if (
    step.declarations.length !== 1 ||
    !t.isIdentifier(first?.id) ||
    !first.init
  )
    return null;
  return { name: first.id.name, value: unwrapCasts(first.init) };
}

function extendedMethod(block: BlockStatement, name: string): string | null {
  const [alias, write, result] = block.body;
  const local = binding(alias);
  if (!local || !t.isIdentifier(local.value, { name })) return null;
  if (block.body.length !== 3 || !t.isReturnStatement(result)) return null;
  if (!t.isIdentifier(result.argument, { name: local.name })) return null;
  const assignment = t.isExpressionStatement(write) ? write.expression : null;
  if (!t.isAssignmentExpression(assignment, { operator: '=' })) return null;
  const { left, right } = assignment;
  if (
    !t.isMemberExpression(left, { computed: false }) ||
    !isFunctionValue(right)
  )
    return null;
  if (!t.isIdentifier(left.object, { name: local.name })) return null;
  return t.isIdentifier(left.property) ? left.property.name : null;
}

function fallbackMethod(step: Statement | undefined): string | null {
  if (!t.isReturnStatement(step) || !step.argument) return null;
  const object = unwrapCasts(step.argument);
  if (!t.isObjectExpression(object) || object.properties.length !== 1)
    return null;
  const [method] = object.properties;
  if (
    !t.isObjectProperty(method) ||
    method.computed ||
    !isFunctionValue(method.value)
  )
    return null;
  return t.isIdentifier(method.key) ? method.key.name : null;
}

// A callback ref can still be empty when the factory runs
export function guardedHandleMethod(body: BlockStatement): string | null {
  const [read, guard, fallback] = body.body;
  const node = binding(read);
  if (!node || !t.isMemberExpression(node.value, { computed: false }))
    return null;
  if (!t.isIdentifier(node.value.property, { name: 'current' })) return null;
  if (
    !t.isIfStatement(guard) ||
    guard.alternate ||
    !t.isBlockStatement(guard.consequent)
  )
    return null;
  if (
    body.body.length !== 3 ||
    !t.isIdentifier(guard.test, { name: node.name })
  )
    return null;
  const name = extendedMethod(guard.consequent, node.name);
  return name === fallbackMethod(fallback) ? name : null;
}
