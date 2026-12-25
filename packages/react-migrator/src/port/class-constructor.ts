import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  ClassMethod,
  ClassProperty,
  Expression,
  Statement,
} from '@babel/types';
import { babelTypes as t, someNode } from '../source-graph.ts';
import { isFunctionValue, thisMemberName } from './react-shapes.ts';

function isAnimatedValue(value: Expression, member: NodePath<ClassMethod>) {
  if (!t.isNewExpression(value) || value.arguments.length !== 1) return false;
  if (!t.isNumericLiteral(value.arguments[0])) return false;
  const { callee } = value;
  if (!t.isMemberExpression(callee, { computed: false })) return false;
  if (!t.isIdentifier(callee.property, { name: 'Value' })) return false;
  if (!t.isIdentifier(callee.object)) return false;
  const binding = member.scope.getBinding(callee.object.name)?.path;
  if (!binding?.isImportSpecifier()) return false;
  const source = binding.parent;
  if (!t.isImportDeclaration(source) || source.source.value !== 'react-native')
    return false;
  if ([binding.node.importKind, source.importKind].includes('type'))
    return false;
  return t.isIdentifier(binding.node.imported, { name: 'Animated' });
}

function availableFields(owner: ClassDeclaration) {
  const fields = new Map<string, ClassProperty>();
  for (const node of owner.body.body) {
    if (!t.isClassProperty(node) || node.static) continue;
    if (node.computed || !t.isIdentifier(node.key) || node.decorators?.length)
      return;
    // An eager initializer could observe a field before the constructor sets it
    if (node.value && !isFunctionValue(node.value)) return;
    if (!node.value && node.key.name !== 'state')
      fields.set(node.key.name, node);
  }
  return fields;
}

// Field values must be ready before render. Only independent statements can wait for mount
export function onceStatements(
  member: NodePath<ClassMethod>,
  owner: ClassDeclaration,
): Statement[] | null {
  if (initializeFields(owner, member)) return [];
  const { body, params } = member.node;
  const own = body.body.filter(statement => {
    if (!t.isExpressionStatement(statement)) return true;
    const { expression } = statement;
    if (t.isCallExpression(expression)) return !t.isSuper(expression.callee);
    if (
      !t.isAssignmentExpression(expression) ||
      !t.isCallExpression(expression.right)
    )
      return true;
    const { callee } = expression.right;
    return (
      !t.isMemberExpression(callee) ||
      !t.isIdentifier(callee.property, { name: 'bind' })
    );
  });
  const isBound = own.some(statement =>
    someNode(
      statement,
      each => t.isThisExpression(each) || t.isReturnStatement(each),
    ),
  );
  if (isBound) return null;
  const [param] = params;
  const binding = t.isIdentifier(param)
    ? member.scope.getBinding(param.name)
    : undefined;
  for (const reference of binding?.referencePaths ?? []) {
    reference.replaceWith(
      t.memberExpression(t.thisExpression(), t.identifier('props')),
    );
  }
  return own;
}

function initializeFields(
  owner: ClassDeclaration,
  member: NodePath<ClassMethod>,
): boolean {
  const [first, ...rest] = member.node.body.body;
  const [param] = member.node.params;
  if (member.node.params.length !== 1 || !t.isIdentifier(param)) return false;
  if (!rest.length || !t.isExpressionStatement(first)) return false;
  const call = first.expression;
  if (!t.isCallExpression(call) || !t.isSuper(call.callee)) return false;
  if (call.arguments.length !== 1) return false;
  if (!t.isIdentifier(call.arguments[0], { name: param.name })) return false;
  const fields = availableFields(owner);
  if (!fields) return false;
  return assignFields(rest, fields, member);
}

// Defer writes until every constructor assignment has a matching field
function assignFields(
  rest: Statement[],
  fields: Map<string, ClassProperty>,
  member: NodePath<ClassMethod>,
): boolean {
  const values = new Map<ClassProperty, Expression>();
  for (const statement of rest) {
    if (!t.isExpressionStatement(statement)) return false;
    const assignment = statement.expression;
    if (!t.isAssignmentExpression(assignment, { operator: '=' })) return false;
    const name = thisMemberName(assignment.left);
    const field = name && fields.get(name);
    if (!field || values.has(field)) return false;
    const value = assignment.right;
    if (!t.isBooleanLiteral(value) && !isAnimatedValue(value, member))
      return false;
    values.set(field, value);
  }
  for (const [field, value] of values) field.value = value;
  return true;
}
