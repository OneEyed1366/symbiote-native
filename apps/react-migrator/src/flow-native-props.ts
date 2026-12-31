import type { Program, Statement } from '@babel/types';
import { babelTypes as t } from './babel-runtime.ts';

const VIEW_PROPS = 'ViewProps';

// Codegen requires `extends ViewProps`, even when Flow overrides fields of the base
export function projectFlowBase(program: Program): boolean {
  const imports = program.body.flatMap(node =>
    t.isImportDeclaration(node) ? node.specifiers : [],
  );
  const original = imports.find(spec => spec.local.name === VIEW_PROPS);
  if (!original) return false;
  for (const statement of program.body) {
    const node = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    if (!t.isTSInterfaceDeclaration(node)) continue;
    const base = node.extends?.[0];
    if (!base || !t.isIdentifier(base.expression, { name: VIEW_PROPS }))
      continue;
    const keys = node.body.body.flatMap(field =>
      t.isTSPropertySignature(field) && t.isIdentifier(field.key)
        ? [t.tsLiteralType(t.stringLiteral(field.key.name))]
        : [],
    );
    if (!keys.length) continue;
    original.local = t.identifier('NativeViewBase');
    base.typeParameters = t.tsTypeParameterInstantiation([
      t.tsTypeReference(t.identifier(original.local.name)),
      t.tsUnionType(keys),
    ]);
    return true;
  }
  return false;
}

// RN codegen recognizes inherited `ViewProps` only in an `extends` clause
export function extendNativeProps(program: Program): void {
  const target = program.body.find(node => t.isExportDefaultDeclaration(node));
  if (!target) return;
  const expression = target.declaration;
  const call = t.isTSAsExpression(expression)
    ? expression.expression
    : expression;
  if (
    !t.isCallExpression(call) ||
    !t.isIdentifier(call.callee, { name: 'codegenNativeComponent' })
  )
    return;
  const props = call.typeParameters?.params[0];
  if (!t.isTSTypeReference(props) || !t.isIdentifier(props.typeName)) return;
  const name = props.typeName.name;
  program.body = program.body.map(statement =>
    nativeInterface(statement, name),
  );
}

function nativeInterface(statement: Statement, name: string): Statement {
  const alias = t.isExportNamedDeclaration(statement)
    ? statement.declaration
    : statement;
  if (!t.isTSTypeAliasDeclaration(alias) || alias.id.name !== name)
    return statement;
  const wrapper = alias.typeAnnotation;
  if (
    !t.isTSTypeReference(wrapper) ||
    !t.isIdentifier(wrapper.typeName, { name: 'Readonly' })
  )
    return statement;
  const shape = wrapper.typeParameters?.params[0];
  if (!t.isTSIntersectionType(shape) || shape.types.length !== 2)
    return statement;
  const [base, fields] = shape.types;
  if (
    !t.isTSTypeReference(base) ||
    !t.isIdentifier(base.typeName, { name: VIEW_PROPS })
  )
    return statement;
  if (!t.isTSTypeLiteral(fields)) return statement;
  for (const field of fields.members) {
    if (t.isTSPropertySignature(field)) field.readonly = true;
  }
  const parent = t.tsExpressionWithTypeArguments(base.typeName);
  const result = t.tsInterfaceDeclaration(
    alias.id,
    alias.typeParameters,
    [parent],
    t.tsInterfaceBody(fields.members),
  );
  t.inheritsComments(result, alias);
  if (!t.isExportNamedDeclaration(statement)) return result;
  statement.declaration = result;
  return statement;
}
