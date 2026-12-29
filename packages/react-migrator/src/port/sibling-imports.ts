// Rewrites imports of hand-ported `@symbiote-native/*` sibling packages
import type { NodePath } from '@babel/traverse';
import type { ImportDeclaration } from '@babel/types';
import { babelTypes as t, importedNameOf } from '../source-graph.ts';
import { injectedHookName } from './angular/hook-names.ts';
import { isHookName } from './react-shapes.ts';
import { PORT_TARGET } from './targets.ts';
import { isTypeSpecifier } from './type-imports.ts';
import type { IPackageState } from './vue-sfc/sfc-imports.ts';

// What our package calls a name upstream wrote: that name, else its `I` form
const spelledBy = (exported: ReadonlySet<string>, name: string): string =>
  !exported.has(name) && exported.has(`I${name}`) ? `I${name}` : name;

// A type read off `import * as NS` as `NS.Name` is renamed in place
function renameNamespaceTypes(
  declaration: NodePath<ImportDeclaration>,
  exported: ReadonlySet<string>,
): void {
  const namespaces = new Set<string>();
  for (const specifier of declaration.node.specifiers) {
    if (t.isImportNamespaceSpecifier(specifier))
      namespaces.add(specifier.local.name);
  }
  if (namespaces.size === 0) return;
  // Babel's scope lists no reference made from a type position, so the program is walked
  declaration.parentPath.traverse({
    TSQualifiedName(path) {
      const { left, right } = path.node;
      if (t.isIdentifier(left) && namespaces.has(left.name))
        right.name = spelledBy(exported, right.name);
    },
  });
}

// A type the sibling leaves out, as a web-only field's, is typed `object` where it was used
function typeMissingAsUnknown(
  declaration: NodePath<ImportDeclaration>,
  exported: ReadonlySet<string>,
): void {
  const missing = new Set<string>();
  declaration.node.specifiers = declaration.node.specifiers.filter(
    specifier => {
      const isMissing =
        t.isImportSpecifier(specifier) &&
        isTypeSpecifier(declaration.node, specifier) &&
        !exported.has(importedNameOf(specifier));
      if (isMissing) missing.add(specifier.local.name);
      return !isMissing;
    },
  );
  if (missing.size === 0) return;
  declaration.parentPath.traverse({
    TSTypeReference(path) {
      const { typeName } = path.node;
      if (t.isIdentifier(typeName) && missing.has(typeName.name))
        path.replaceWith(t.tsObjectKeyword());
    },
  });
}

function renameAngularSiblingHooks(
  declaration: NodePath<ImportDeclaration>,
  exported: ReadonlySet<string> | undefined,
): void {
  for (const specifier of declaration.node.specifiers) {
    if (
      !t.isImportSpecifier(specifier) ||
      isTypeSpecifier(declaration.node, specifier)
    )
      continue;
    const imported = importedNameOf(specifier);
    if (!isHookName(imported) || exported?.has(imported)) continue;
    const renamed = injectedHookName(imported);
    if (exported !== undefined && !exported.has(renamed)) continue;
    specifier.imported = t.identifier(renamed);
  }
}

// A package of ours already ported by hand is imported where upstream's own was
// Answers whether the import is gone, with nothing left in it to take
export function useSibling(
  declaration: NodePath<ImportDeclaration>,
  state: IPackageState,
): boolean {
  const ours = state.siblings[declaration.node.source.value];
  if (ours === undefined) return false;
  declaration.node.source = t.stringLiteral(ours);
  const exported = state.siblingExports[ours];
  if (state.target === PORT_TARGET.angular)
    renameAngularSiblingHooks(declaration, exported);
  if (exported === undefined) return false;
  for (const specifier of declaration.node.specifiers) {
    if (t.isImportSpecifier(specifier))
      specifier.imported = t.identifier(
        spelledBy(exported, importedNameOf(specifier)),
      );
  }
  renameNamespaceTypes(declaration, exported);
  const before = declaration.node.specifiers.length;
  typeMissingAsUnknown(declaration, exported);
  const isEmptied = before > 0 && declaration.node.specifiers.length === 0;
  if (isEmptied) declaration.remove();
  return isEmptied;
}
