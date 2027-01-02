// Which imports of a ported module only types read, and how that is written
import type { NodePath } from '@babel/traverse';
import type { ExportNamedDeclaration, ImportDeclaration } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { REACT_MODULE } from './react-shapes.ts';
import { TYPE_ONLY } from './vue-sfc/sfc-imports.ts';

// `export type { Name }` hands a name on as a type, as an annotation reads it
export const isInType = (reference: NodePath): boolean =>
  reference.find(
    path =>
      path.isTSType() ||
      path.isTSExpressionWithTypeArguments() ||
      (path.isExportNamedDeclaration() && path.node.exportKind === TYPE_ONLY),
  ) !== null;

// A specifier no value reads is used as a type only, which `verbatimModuleSyntax` makes explicit
export function markTypeOnlySpecifiers(
  declaration: NodePath<ImportDeclaration>,
): void {
  if (declaration.node.importKind === TYPE_ONLY) return;
  for (const specifier of declaration.node.specifiers) {
    if (!t.isImportSpecifier(specifier) || specifier.importKind === TYPE_ONLY)
      continue;
    const references =
      declaration.scope.getBinding(specifier.local.name)?.referencePaths ?? [];
    if (references.every(isInType)) specifier.importKind = TYPE_ONLY;
  }
}

// A type of `react` may still name what no value reads, and Babel's scope does not count types.
// So each stays as a type import, apart since one cannot hold a default and names, and
// `pruneUnusedImports` drops those nothing names
export function keepReactTypes(declaration: NodePath<ImportDeclaration>): void {
  const kept = declaration.node.specifiers.flatMap(specifier => {
    const binding = declaration.scope.getBinding(specifier.local.name);
    const references = binding?.referencePaths ?? [];
    const needsConstructor = references.some(
      ref => ref.node.extra?.webInstanceCheck === true,
    );
    if (!needsConstructor && !references.every(isInType)) return [];
    if (t.isImportSpecifier(specifier)) specifier.importKind = 'value';
    const apart = t.importDeclaration(
      [specifier],
      t.stringLiteral(REACT_MODULE),
    );
    if (!needsConstructor) apart.importKind = TYPE_ONLY;
    return [apart];
  });
  if (kept.length === 0) declaration.remove();
  else declaration.replaceWithMultiple(kept);
}

export function isTypeSpecifier(
  declaration: ImportDeclaration,
  specifier: ImportDeclaration['specifiers'][number],
) {
  const isTypeKind =
    t.isImportSpecifier(specifier) && specifier.importKind === TYPE_ONLY;
  return declaration.importKind === TYPE_ONLY || isTypeKind;
}

function isTypeOnlyLocal(
  declaration: NodePath<ExportNamedDeclaration>,
  localName: string,
): boolean {
  const binding = declaration.scope.getBinding(localName);
  if (binding !== undefined) {
    const { path } = binding;
    if (
      path.isImportSpecifier() ||
      path.isImportDefaultSpecifier() ||
      path.isImportNamespaceSpecifier()
    ) {
      return (
        path.parentPath.isImportDeclaration() &&
        isTypeSpecifier(path.parentPath.node, path.node)
      );
    }
    return path.isTSTypeAliasDeclaration() || path.isTSInterfaceDeclaration();
  }
  const program = declaration.parentPath;
  if (!program.isProgram()) return false;
  return program.node.body.some(statement => {
    const inner = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    return (
      (t.isTSTypeAliasDeclaration(inner) ||
        t.isTSInterfaceDeclaration(inner)) &&
      inner.id.name === localName
    );
  });
}

// Re-exporting a type-only import or local type needs `type`, as `verbatimModuleSyntax` requires
export function markTypeOnlyExportSpecifiers(
  declaration: NodePath<ExportNamedDeclaration>,
): void {
  const { node } = declaration;
  if (node.source != null || node.exportKind === TYPE_ONLY) return;
  if (node.specifiers.length === 0) return;
  for (const specifier of node.specifiers) {
    if (!t.isExportSpecifier(specifier) || specifier.exportKind === TYPE_ONLY)
      continue;
    if (isTypeOnlyLocal(declaration, specifier.local.name))
      specifier.exportKind = TYPE_ONLY;
  }
  const isAllTypeOnly = node.specifiers.every(
    specifier =>
      t.isExportSpecifier(specifier) && specifier.exportKind === TYPE_ONLY,
  );
  if (isAllTypeOnly) {
    node.exportKind = TYPE_ONLY;
    for (const specifier of node.specifiers) {
      if (t.isExportSpecifier(specifier)) specifier.exportKind = null;
    }
  }
}
