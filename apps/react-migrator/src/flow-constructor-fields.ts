import type {
  Class,
  ClassMethod,
  ClassProperty,
  ExpressionStatement,
  TSType,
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

function isDefinitelyAssignableField(
  member: Class['body']['body'][number],
): member is ClassProperty {
  if (!t.isClassProperty(member)) return false;
  if (member.static || member.declare) return false;
  if (member.optional || member.definite) return false;
  if (member.value !== null && member.value !== undefined) return false;
  if (
    !t.isIdentifier(member.key) ||
    !t.isTSTypeAnnotation(member.typeAnnotation)
  )
    return false;
  const type = member.typeAnnotation.typeAnnotation;
  if (t.isTSAnyKeyword(type) || t.isTSUnknownKeyword(type)) return false;
  const acceptsUndefined =
    t.isTSUnionType(type) &&
    type.types.some(part => t.isTSUndefinedKeyword(part));
  return !acceptsUndefined;
}

// Kept apart so constructor scanning stays readable: one branch per assignment form
function recordObjectThisCall(
  expr: ExpressionStatement['expression'],
  definedNames: Set<string>,
): boolean {
  if (!t.isCallExpression(expr) || !t.isMemberExpression(expr.callee))
    return false;
  const isObjectThis =
    t.isIdentifier(expr.callee.object, { name: 'Object' }) &&
    t.isThisExpression(expr.arguments[0]);
  if (!isObjectThis || !t.isIdentifier(expr.callee.property)) return false;
  const method = expr.callee.property.name;
  if (method === 'assign') return true;
  if (method === 'defineProperty' && t.isStringLiteral(expr.arguments[1]))
    definedNames.add(expr.arguments[1].value);
  return false;
}

function scanConstructorAssignments(constructor: ClassMethod): {
  copiesViaAssign: boolean;
  definedNames: Set<string>;
  assignedNames: Set<string>;
  earlyReturn: boolean;
} {
  const definedNames = new Set<string>();
  const assignedNames = new Set<string>();
  let earlyReturn = false;
  let copiesViaAssign = false;
  for (const statement of constructor.body.body) {
    if (t.isIfStatement(statement)) {
      const body = t.isBlockStatement(statement.consequent)
        ? statement.consequent.body
        : [statement.consequent];
      earlyReturn ||= body.some(
        item => t.isReturnStatement(item) && item.argument !== null,
      );
      continue;
    }
    if (!t.isExpressionStatement(statement)) continue;
    const expr = statement.expression;
    if (t.isAssignmentExpression(expr, { operator: '=' })) {
      const name = thisMemberName(expr.left);
      if (name) assignedNames.add(name);
      continue;
    }
    copiesViaAssign ||= recordObjectThisCall(expr, definedNames);
  }
  return { copiesViaAssign, definedNames, assignedNames, earlyReturn };
}

function markDefiniteConstructorFields(
  node: Class,
  constructor: ClassMethod,
): void {
  const { copiesViaAssign, definedNames, assignedNames, earlyReturn } =
    scanConstructorAssignments(constructor);
  if (!copiesViaAssign && definedNames.size === 0 && !earlyReturn) return;
  for (const member of node.body.body) {
    if (!isDefinitelyAssignableField(member) || !t.isIdentifier(member.key))
      continue;
    const name = member.key.name;
    const coveredByEarly = earlyReturn && assignedNames.has(name);
    if (copiesViaAssign || definedNames.has(name) || coveredByEarly)
      member.definite = true;
  }
}

function instanceTypeOf(type: TSType): string | null {
  if (!t.isTSTypeReference(type)) return null;
  if (!t.isIdentifier(type.typeName, { name: 'InstanceType' })) return null;
  const arg = type.typeParameters?.params[0];
  if (!t.isTSTypeQuery(arg) || !t.isIdentifier(arg.exprName)) return null;
  return arg.exprName.name;
}

// Separate pass so `retypeMethodResultFields` stays short and easy to scan
function collectInstanceTypeFields(
  node: Class,
): Map<string, { prop: ClassProperty; ctor: string }> {
  const fields = new Map<string, { prop: ClassProperty; ctor: string }>();
  for (const member of node.body.body) {
    if (!t.isClassProperty(member) || !t.isIdentifier(member.key)) continue;
    if (!t.isTSTypeAnnotation(member.typeAnnotation)) continue;
    const type = member.typeAnnotation.typeAnnotation;
    const ctor = t.isTSUnionType(type)
      ? (type.types.map(instanceTypeOf).find(Boolean) ?? null)
      : instanceTypeOf(type);
    if (ctor) fields.set(member.key.name, { prop: member, ctor });
  }
  return fields;
}

// Kept apart so `retypeMethodResultFields` stays readable: builds the ReturnType AST node
function methodReturnType(ownerCtor: string, method: string): TSType {
  return t.tsTypeReference(
    t.identifier('ReturnType'),
    t.tsTypeParameterInstantiation([
      t.tsIndexedAccessType(
        t.tsTypeReference(
          t.identifier('InstanceType'),
          t.tsTypeParameterInstantiation([
            t.tsTypeQuery(t.identifier(ownerCtor)),
          ]),
        ),
        t.tsLiteralType(t.stringLiteral(method)),
      ),
    ]),
  );
}

// Retypes a field declared as InstanceType<typeof X> when it only receives a method return value
function retypeMethodResultFields(node: Class): void {
  const fields = collectInstanceTypeFields(node);
  if (fields.size === 0) return;
  const constructed = new Set<string>();
  const assigned = new Map<string, { ownerCtor: string; method: string }>();
  t.traverseFast(node, inner => {
    if (!t.isAssignmentExpression(inner, { operator: '=' })) return;
    const target = thisMemberName(inner.left);
    if (!target || !fields.has(target)) return;
    if (t.isNewExpression(inner.right)) {
      constructed.add(target);
      return;
    }
    if (!t.isCallExpression(inner.right)) return;
    const callee = inner.right.callee;
    if (!t.isMemberExpression(callee) || callee.computed) return;
    if (!t.isIdentifier(callee.property)) return;
    const owner = fields.get(thisMemberName(callee.object) ?? '');
    if (owner)
      assigned.set(target, {
        ownerCtor: owner.ctor,
        method: callee.property.name,
      });
  });
  for (const [name, { ownerCtor, method }] of assigned) {
    if (constructed.has(name)) continue;
    const entry = fields.get(name);
    if (!entry || !t.isTSTypeAnnotation(entry.prop.typeAnnotation)) continue;
    const replacement = methodReturnType(ownerCtor, method);
    const current = entry.prop.typeAnnotation.typeAnnotation;
    if (t.isTSUnionType(current)) {
      entry.prop.typeAnnotation.typeAnnotation = t.tsUnionType(
        current.types.map(part => (instanceTypeOf(part) ? replacement : part)),
      );
    } else if (instanceTypeOf(current)) {
      entry.prop.typeAnnotation.typeAnnotation = replacement;
    }
  }
}

export function declareConstructorFields(node: Class): void {
  retypeMethodResultFields(node);
  const constructor = node.body.body.find((member): member is ClassMethod =>
    t.isClassMethod(member, { kind: 'constructor' }),
  );
  if (!constructor) return;
  markDefiniteConstructorFields(node, constructor);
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
