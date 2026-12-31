import ts from 'typescript';

// Helper for property-to-property checks so `publicFieldType` stays flat
function propertyFieldType(
  fieldType: ts.TypeNode,
  member: ts.PropertyDeclaration,
  value: ts.Expression,
): ts.TypeNode | undefined {
  const memberType = member.type;
  if (!memberType) return;
  if (ts.isConditionalExpression(value)) {
    const isReadonly =
      (ts.getCombinedModifierFlags(member) & ts.ModifierFlags.Readonly) !== 0;
    if (isReadonly && ts.isUnionTypeNode(fieldType)) return fieldType;
    return;
  }
  if (
    !ts.isStringLiteral(value) ||
    fieldType.kind !== ts.SyntaxKind.StringKeyword
  ) {
    return;
  }
  if (!ts.isLiteralTypeNode(memberType)) return;
  const { literal } = memberType;
  if (ts.isStringLiteral(literal) && literal.text === value.text) {
    return fieldType;
  }
}

// A public literal alone cannot justify narrowing a wider Flow field
export function publicFieldType(
  field: ts.PropertyDeclaration | ts.MethodDeclaration | undefined,
  member: ts.PropertyDeclaration | ts.MethodDeclaration | undefined,
  value: ts.Expression,
): ts.TypeNode | undefined {
  if (!field || !member) return;
  if (!ts.isPropertyDeclaration(field) || !field.type) return;
  if (ts.isMethodDeclaration(member)) {
    if (ts.isArrowFunction(value) && value.type) return field.type;
    return;
  }
  return propertyFieldType(field.type, member, value);
}

function variableLiteral(
  statement: ts.VariableStatement,
  name: string,
): { found: boolean; literal?: string } {
  const isConst =
    (ts.getCombinedNodeFlags(statement.declarationList) &
      ts.NodeFlags.Const) !==
    0;
  let result: { found: boolean; literal?: string } = { found: false };
  for (const declaration of statement.declarationList.declarations) {
    if (!ts.isIdentifier(declaration.name) || declaration.name.text !== name)
      continue;
    const initializer = declaration.initializer;
    const literal =
      isConst && initializer && ts.isStringLiteral(initializer)
        ? initializer.text
        : undefined;
    if (result.found || literal === undefined) return { found: true };
    result = { found: true, literal };
  }
  return result;
}

function constStringLiteral(
  value: ts.Expression,
  source: ts.SourceFile,
  shadowed: ReadonlySet<string>,
): string | undefined {
  if (ts.isStringLiteral(value)) return value.text;
  if (!ts.isIdentifier(value) || shadowed.has(value.text)) return;
  let found: string | undefined;
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const match = variableLiteral(statement, value.text);
    if (!match.found) continue;
    if (found !== undefined || match.literal === undefined) return;
    found = match.literal;
  }
  return found;
}

// Narrow inherited Error.name only when a constructor assigns an immutable matching literal
export function inheritedErrorNameMatches(
  member: ts.PropertyDeclaration | ts.MethodDeclaration | undefined,
  value: ts.Expression,
  source: ts.SourceFile,
  shadowed: ReadonlySet<string>,
): boolean {
  if (!member || !ts.isPropertyDeclaration(member) || !member.type)
    return false;
  if (
    !ts.isLiteralTypeNode(member.type) ||
    !ts.isStringLiteral(member.type.literal)
  )
    return false;
  return (
    constStringLiteral(value, source, shadowed) === member.type.literal.text
  );
}
