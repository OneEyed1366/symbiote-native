import type {
  Class,
  ClassMethod,
  ClassProperty,
  ExpressionStatement,
} from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';
import { thisMemberName } from './this-member.ts';
import { typeReduceAccumulator } from './flow-reduce-accumulator.ts';
import { typeParameters } from './flow-local-inference.ts';

function fieldFor(statement: ExpressionStatement): ClassProperty | null {
  const assignment = statement.expression;
  if (!t.isAssignmentExpression(assignment, { operator: '=' })) return null;
  const { left, right } = assignment;
  const name = thisMemberName(left);
  if (!name) return null;
  if (
    t.isBinaryExpression(right, { operator: '+' }) &&
    t.isStringLiteral(right.left)
  ) {
    const field = t.classProperty(
      t.identifier(name),
      null,
      t.tsTypeAnnotation(t.tsStringKeyword()),
    );
    field.declare = true;
    return field;
  }
  if (!t.isArrowFunctionExpression(right) || right.params.length !== 0)
    return null;
  if (!t.isTSTypeAnnotation(right.returnType)) return null;
  const signature = t.tsFunctionType(
    null,
    [],
    t.cloneNode(right.returnType, true),
  );
  const field = t.classProperty(
    t.identifier(name),
    null,
    t.tsTypeAnnotation(signature),
  );
  field.declare = true;
  return field;
}

function assignedCallback(
  member: ClassMethod,
  name: string,
): ClassProperty | null {
  for (const item of member.body.body) {
    if (
      !t.isExpressionStatement(item) ||
      !t.isAssignmentExpression(item.expression, { operator: '=' })
    )
      continue;
    const { left, right } = item.expression;
    if (thisMemberName(left) !== name || !t.isIdentifier(right)) continue;
    const param = member.params.find(value =>
      t.isIdentifier(value, { name: right.name }),
    );
    if (!t.isIdentifier(param)) continue;
    typeParameters([param]);
    if (!t.isTSTypeAnnotation(param.typeAnnotation)) continue;
    const parameterType = param.typeAnnotation.typeAnnotation;
    if (!t.isTSFunctionType(parameterType) && !t.isTSAnyKeyword(parameterType))
      continue;
    const type = t.tsUnionType([
      t.cloneNode(parameterType, true),
      t.tsNullKeyword(),
    ]);
    const field = t.classProperty(
      t.identifier(name),
      null,
      t.tsTypeAnnotation(type),
    );
    field.declare = true;
    field.optional = true;
    return field;
  }
  return null;
}

function nullableCallback(
  node: Class,
  statement: ExpressionStatement,
): ClassProperty | null {
  const assignment = statement.expression;
  if (
    !t.isAssignmentExpression(assignment, { operator: '=' }) ||
    !t.isNullLiteral(assignment.right)
  )
    return null;
  const name = thisMemberName(assignment.left);
  if (!name) return null;
  for (const member of node.body.body) {
    if (!t.isClassMethod(member)) continue;
    const field = assignedCallback(member, name);
    if (field) return field;
  }
  return null;
}

export function declareConstructorFields(node: Class): void {
  const constructor = node.body.body.find((member): member is ClassMethod =>
    t.isClassMethod(member, { kind: 'constructor' }),
  );
  if (!constructor) return;
  const names = new Set(
    node.body.body.flatMap(member =>
      'key' in member && t.isIdentifier(member.key) ? [member.key.name] : [],
    ),
  );
  for (const statement of constructor.body.body) {
    if (!t.isExpressionStatement(statement)) continue;
    typeReduceAccumulator(node, statement);
    const field = fieldFor(statement) ?? nullableCallback(node, statement);
    if (!field || !t.isIdentifier(field.key) || names.has(field.key.name))
      continue;
    names.add(field.key.name);
    node.body.body.unshift(field);
  }
}
