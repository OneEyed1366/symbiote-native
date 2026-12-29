// AST helpers shared across sibling `.d.ts` merging passes
import type { Node, Program, Statement } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { TYPE_ONLY } from './react-shapes.ts';

export const innerOf = (statement: Statement): Node => {
  if (t.isExportNamedDeclaration(statement))
    return statement.declaration ?? statement;
  if (t.isExportDefaultDeclaration(statement)) return statement.declaration;
  return statement;
};

export function bindingNamesOf(decl: Node): string[] {
  if (t.isFunctionDeclaration(decl)) return decl.id ? [decl.id.name] : [];
  if (t.isClassDeclaration(decl)) return decl.id ? [decl.id.name] : [];
  if (!t.isVariableDeclaration(decl)) return [];
  return decl.declarations.flatMap(item =>
    Object.keys(t.getBindingIdentifiers(item.id)),
  );
}

export function topLevelBindings(program: Program): Set<string> {
  const lists = program.body.map(statement => {
    if (t.isImportDeclaration(statement))
      return statement.specifiers.map(s => s.local.name);
    return bindingNamesOf(innerOf(statement));
  });
  return new Set(lists.flat());
}

function reExportedTypeNames(statement: Statement): string[] {
  if (!t.isExportNamedDeclaration(statement) || !statement.source) return [];
  const isTypeOnly = statement.exportKind === TYPE_ONLY;
  return statement.specifiers.flatMap(spec => {
    if (!t.isExportSpecifier(spec) || !t.isIdentifier(spec.exported)) return [];
    return isTypeOnly || spec.exportKind === TYPE_ONLY
      ? [spec.exported.name]
      : [];
  });
}

export function declaredTypeNames(program: Program): Set<string> {
  const found = new Set<string>();
  for (const statement of program.body) {
    const inner = innerOf(statement);
    if (
      t.isTSTypeAliasDeclaration(inner) ||
      t.isTSInterfaceDeclaration(inner)
    ) {
      found.add(inner.id.name);
      continue;
    }
    for (const name of reExportedTypeNames(statement)) found.add(name);
  }
  return found;
}

export function exportedNamesIn(program: Program): Set<string> {
  const lists = program.body.flatMap(statement => {
    if (t.isExportDefaultDeclaration(statement)) return [['default']];
    if (!t.isExportNamedDeclaration(statement)) return [[]];
    if (statement.exportKind === TYPE_ONLY) return [[]];
    const named = statement.specifiers.flatMap(spec => {
      if (!t.isExportSpecifier(spec) || !t.isIdentifier(spec.exported))
        return [];
      return spec.exportKind === TYPE_ONLY ? [] : [spec.exported.name];
    });
    return [[...named, ...bindingNamesOf(innerOf(statement))]];
  });
  return new Set(lists.flat());
}

export function enumAlias(
  node: Extract<Node, { type: 'TSEnumDeclaration' }>,
  exported: boolean,
): Statement {
  const values = node.members.flatMap(member => {
    if (!t.isTSEnumMember(member) || !member.initializer) return [];
    const init = member.initializer;
    return t.isStringLiteral(init) || t.isNumericLiteral(init)
      ? [t.tsLiteralType(t.cloneNode(init, true))]
      : [];
  });
  const alias = t.tsTypeAliasDeclaration(
    t.identifier(node.id.name),
    null,
    values.length > 0 ? t.tsUnionType(values) : t.tsNeverKeyword(),
  );
  return exported ? t.exportNamedDeclaration(alias, [], null) : alias;
}

export function unwrapAmbientModule(body: readonly Statement[]): Statement[] {
  return body.flatMap(statement =>
    t.isTSModuleDeclaration(statement) &&
    t.isStringLiteral(statement.id) &&
    t.isTSModuleBlock(statement.body)
      ? statement.body.body
      : [statement],
  );
}
