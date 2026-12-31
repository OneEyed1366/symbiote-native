import type { NodePath } from '@babel/traverse';
import type { CatchClause, File, TSType, TSTypeElement } from '@babel/types';
import { babelTypes as t, traverse } from '../source-graph.ts';
import { keyOf } from './native-handler-types.ts';

export function destructuredInput(site: NodePath, name: string) {
  const handler = site.scope.getBinding(name);
  if (!handler?.constant || !handler.path.isVariableDeclarator()) return;
  const { id, init } = handler.path.node;
  if (!t.isObjectPattern(id) || !t.isIdentifier(init)) return;
  const key = keyOf(id, name);
  const props = handler.path.scope.getBinding(init.name)?.path;
  if (!key || !props?.isIdentifier() || !props.parentPath.isFunction()) return;
  const { params } = props.parentPath.node;
  if (!params.includes(props.node)) return;
  const annotation = props.node.typeAnnotation;
  if (t.isTSTypeAnnotation(annotation))
    return { key, type: annotation.typeAnnotation };
}

function forwardedReason(path: NodePath<CatchClause>) {
  const { param, body } = path.node;
  if (!t.isIdentifier(param)) return;
  const [first] = body.body;
  if (!t.isExpressionStatement(first)) return;
  const guard = first.expression;
  if (
    !t.isLogicalExpression(guard, { operator: '&&' }) ||
    !t.isIdentifier(guard.left)
  )
    return;
  const call = guard.right;
  if (
    !t.isCallExpression(call) ||
    !t.isIdentifier(call.callee, { name: guard.left.name })
  )
    return;
  if (
    call.arguments.length !== 1 ||
    !t.isIdentifier(call.arguments[0], { name: param.name })
  )
    return;
  return destructuredInput(path.get('body'), guard.left.name);
}

export function rejectionFields(
  ast: File,
  resolve: (type: TSType) => string | null,
  fields: Set<string>,
): void {
  if (!ast.program.extra?.fromFlow) return;
  traverse(ast, {
    CatchClause(path) {
      const target = forwardedReason(path);
      if (!target) return;
      const owner = resolve(target.type);
      if (owner) fields.add(`${owner}.${target.key}`);
    },
  });
}

export function singleArgument(member: TSTypeElement) {
  if (!t.isTSPropertySignature(member)) return;
  const fn = member.typeAnnotation?.typeAnnotation;
  if (!t.isTSFunctionType(fn) || fn.parameters.length !== 1) return;
  const [param] = fn.parameters;
  if (t.isIdentifier(param) && t.isTSTypeAnnotation(param.typeAnnotation))
    return param.typeAnnotation;
}

function widenReason(
  member: TSTypeElement,
  owner: string,
  fields: ReadonlySet<string>,
): void {
  if (!t.isTSPropertySignature(member) || !t.isIdentifier(member.key)) return;
  if (!fields.has(`${owner}.${member.key.name}`)) return;
  const param = singleArgument(member);
  if (!param) return;
  const reason = param.typeAnnotation;
  if (
    t.isTSTypeReference(reason) &&
    t.isIdentifier(reason.typeName, { name: 'Error' })
  ) {
    param.typeAnnotation = t.tsUnknownKeyword();
  }
}

export function typeRejections(
  type: TSType,
  owner: string,
  fields: ReadonlySet<string>,
): void {
  if (t.isTSIntersectionType(type)) {
    for (const part of type.types) typeRejections(part, owner, fields);
  }
  if (
    t.isTSTypeReference(type) &&
    t.isIdentifier(type.typeName, { name: 'Readonly' })
  ) {
    const [inner] = type.typeParameters?.params ?? [];
    if (inner) typeRejections(inner, owner, fields);
  }
  if (t.isTSTypeLiteral(type)) {
    for (const member of type.members) widenReason(member, owner, fields);
  }
}
