import type { NodePath } from '@babel/traverse';
import type { Identifier, IfStatement, MemberExpression } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';

function taggedDate({ node, scope }: NodePath<IfStatement>) {
  const { test } = node;
  if (
    !t.isBinaryExpression(test, { operator: '===' }) ||
    !t.isStringLiteral(test.right, { value: '[object Date]' })
  )
    return;
  const call = test.left;
  if (
    !t.isCallExpression(call) ||
    !t.matchesPattern(call.callee, 'Object.prototype.toString.call')
  )
    return;
  if (scope.getBinding('Object') || call.arguments.length !== 1) return;
  const [value] = call.arguments;
  if (!t.isIdentifier(value)) return;
  const binding = scope.getBinding(value.name);
  if (binding?.constant && binding.path.isVariableDeclarator())
    return binding.path;
}

function indexDateFields(
  site: NodePath,
  read: MemberExpression,
  write: MemberExpression,
  key: Identifier,
): void {
  const parameter = site.scope.getBinding(key.name)?.path.node;
  if (!t.isIdentifier(parameter) || !t.isExpression(read.object)) return;
  const type = parameter.typeAnnotation;
  if (t.isTSTypeAnnotation(type) && t.isTSNumberKeyword(type.typeAnnotation))
    return;
  const fields = site.scope.generateUidIdentifier('fields');
  const typed = t.cloneNode(fields);
  const args = t.tsTypeParameterInstantiation([
    t.tsTypeQuery(t.cloneNode(key)),
    t.tsUnknownKeyword(),
  ]);
  typed.typeAnnotation = t.tsTypeAnnotation(
    t.tsTypeReference(t.identifier('Record'), args),
  );
  site.insertBefore(
    t.variableDeclaration('const', [t.variableDeclarator(typed, read.object)]),
  );
  read.object = fields;
  write.object = t.cloneNode(fields);
}

// Сохраняем проверку тега, т.к. `instanceof` не узнаёт даты из другого контекста
export function typeDateMutation(path: NodePath<IfStatement>): void {
  const binding = taggedDate(path);
  if (!binding || binding.parentPath.node !== path.getPrevSibling().node)
    return;
  const { init, id } = binding.node;
  if (!t.isIdentifier(id) || !t.isMemberExpression(init, { computed: true }))
    return;
  if (!t.isIdentifier(init.object) || !t.isIdentifier(init.property)) return;
  const { consequent, test } = path.node;
  if (!t.isBlockStatement(consequent)) return;
  const [first] = consequent.body;
  if (
    !t.isExpressionStatement(first) ||
    !t.isAssignmentExpression(first.expression, { operator: '=' })
  )
    return;
  const { left, right } = first.expression;
  if (!t.isNodesEquivalent(left, init) || !t.isMemberExpression(left)) return;
  if (
    !t.isCallExpression(right) ||
    !t.matchesPattern(right.callee, `${id.name}.getTime`)
  )
    return;
  first.expression.extra = {
    ...first.expression.extra,
    dateFields: init.object.name,
    dateIndex: init.property.name,
  };
  indexDateFields(binding.parentPath, init, left, init.property);
  const value = t.identifier(id.name);
  value.typeAnnotation = t.tsTypeAnnotation(t.tsUnknownKeyword());
  const guard = t.arrowFunctionExpression([value], test);
  const date = t.tsTypeReference(t.identifier('Date'));
  guard.returnType = t.tsTypeAnnotation(
    t.tsTypePredicate(t.identifier(id.name), t.tsTypeAnnotation(date)),
  );
  path.node.test = t.callExpression(guard, [t.identifier(id.name)]);
}
