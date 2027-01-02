import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  ClassMethod,
  ClassProperty,
  Expression,
  Node,
  Statement,
} from '@babel/types';
import { babelTypes as t, someNode } from '../source-graph.ts';
import {
  REACT_MODULE,
  isFunctionValue,
  thisMemberName,
} from './react-shapes.ts';

const TYPE_KIND = 'type';
const CREATE_REF = 'createRef';

function createRefBinding(
  callee: Expression | Node,
): { name: string; isMember: boolean } | null {
  if (
    t.isMemberExpression(callee, { computed: false }) &&
    t.isIdentifier(callee.property, { name: CREATE_REF }) &&
    t.isIdentifier(callee.object)
  ) {
    return { name: callee.object.name, isMember: true };
  }
  return t.isIdentifier(callee, { name: CREATE_REF })
    ? { name: callee.name, isMember: false }
    : null;
}

function isCreateRefCall(value: Expression, member: NodePath<ClassMethod>) {
  if (!t.isCallExpression(value) || value.arguments.length !== 0) return false;
  const target = createRefBinding(value.callee);
  if (target === null) return false;
  const binding = member.scope.getBinding(target.name)?.path;
  if (!binding || !t.isImportDeclaration(binding.parent)) return false;
  if (binding.parent.source.value !== REACT_MODULE) return false;
  if (binding.parent.importKind === TYPE_KIND) return false;
  if (target.isMember)
    return binding.isImportDefaultSpecifier() || binding.isImportNamespaceSpecifier();
  return (
    binding.isImportSpecifier() &&
    binding.node.importKind !== TYPE_KIND &&
    t.isIdentifier(binding.node.imported, { name: CREATE_REF })
  );
}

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

function isSelfBindStatement(statement: Statement): boolean {
  if (!t.isExpressionStatement(statement)) return false;
  const { expression } = statement;
  if (
    !t.isAssignmentExpression(expression, { operator: '=' }) ||
    !t.isCallExpression(expression.right)
  )
    return false;
  const target = thisMemberName(expression.left);
  const { callee, arguments: args } = expression.right;
  if (!target || !t.isMemberExpression(callee)) return false;
  return (
    t.isIdentifier(callee.property, { name: 'bind' }) &&
    thisMemberName(callee.object) === target &&
    args.length === 1 &&
    t.isThisExpression(args[0])
  );
}

function availableFields(
  owner: ClassDeclaration,
  member: NodePath<ClassMethod>,
) {
  const fields = new Map<string, ClassProperty>();
  for (const node of owner.body.body) {
    if (!t.isClassProperty(node) || node.static) continue;
    if (node.computed || !t.isIdentifier(node.key) || node.decorators?.length)
      return;
    // An eager initializer could observe a field before the constructor sets it
    const { value } = node;
    const isPure =
      value != null &&
      (isFunctionValue(value) ||
        t.isIdentifier(value, { name: 'undefined' }) ||
        isCreateRefCall(value, member));
    if (value && !isPure) return;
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
  const fields = availableFields(owner, member);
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
    if (isSelfBindStatement(statement)) continue;
    if (!t.isExpressionStatement(statement)) return false;
    const assignment = statement.expression;
    if (!t.isAssignmentExpression(assignment, { operator: '=' })) return false;
    const name = thisMemberName(assignment.left);
    const field = name && fields.get(name);
    if (!field || values.has(field)) return false;
    const value = assignment.right;
    if (
      !t.isBooleanLiteral(value) &&
      !isAnimatedValue(value, member) &&
      !isCreateRefCall(value, member)
    )
      return false;
    values.set(field, value);
  }
  for (const [field, value] of values) field.value = value;
  return true;
}
