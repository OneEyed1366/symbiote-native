import type { NodePath } from '@babel/traverse';
import type {
  ExportNamedDeclaration,
  ImportDeclaration,
  Program,
  Statement,
} from '@babel/types';
import {
  babelTypes as t,
  importedNameOf,
  resolveModule,
} from '../source-graph.ts';
import {
  HOST_LIBRARY,
  LIBRARY_SPECIFIERS,
  expoGoPath,
  hookFileOf,
  isExpoGoName,
  libraryHomeOf,
  libraryOutPath,
} from './library-hooks.ts';
import { TYPE_ONLY, portSpecifier } from './vue-sfc/sfc-imports.ts';
import type { IPackageState } from './vue-sfc/sfc-imports.ts';

export type IModuleFile = {
  file: string;
  program: NodePath<Program>;
  state: IPackageState;
  outPath: string;
};

type ILibraryLink = ImportDeclaration | ExportNamedDeclaration;
type ILinkSpecifier = ILibraryLink['specifiers'][number];

// Where a port takes one name of a library import from
function homeOf(
  specifier: ILinkSpecifier,
  link: ILibraryLink,
  module: IModuleFile,
): string {
  const written = link.source?.value ?? '';
  const { library } = module.state;
  if (library === null) return written;
  // The name the source module has for it, empty for a default or a namespace
  const imported = t.isImportSpecifier(specifier)
    ? importedNameOf(specifier)
    : '';
  const name = t.isExportSpecifier(specifier) ? specifier.local.name : imported;
  // `type` sits on the whole statement or on the one specifier, for an import and a re-export alike
  const isValue = ![link, specifier].some(
    node =>
      ('importKind' in node && node.importKind === TYPE_ONLY) ||
      ('exportKind' in node && node.exportKind === TYPE_ONLY),
  );
  if (isValue && isExpoGoName(library, name)) {
    return portSpecifier(module.file, expoGoPath(library), module.state);
  }
  const hookFile = isValue ? hookFileOf(library, name) : null;
  if (hookFile !== null)
    return portSpecifier(module.file, hookFile, module.state);
  return library.declaredIn.has(name) ? HOST_LIBRARY : written;
}

// One statement per place its names now come from
function splitLibraryLink(
  statement: NodePath<ILibraryLink>,
  module: IModuleFile,
): void {
  const { node } = statement;
  const homes = node.specifiers.map(specifier =>
    homeOf(specifier, node, module),
  );
  if (homes.every(home => home === node.source?.value)) return;
  const parts = [...new Set(homes)].map(home => {
    const part = t.cloneNode(node);
    part.source = t.stringLiteral(home);
    for (let at = homes.length - 1; at >= 0; at--) {
      if (homes[at] !== home) part.specifiers.splice(at, 1);
    }
    return part;
  });
  statement.replaceWithMultiple(parts);
}

const isLibraryLink = (
  statement: NodePath<Statement>,
): statement is NodePath<ILibraryLink> =>
  (statement.isImportDeclaration() || statement.isExportNamedDeclaration()) &&
  LIBRARY_SPECIFIERS.has(statement.node.source?.value ?? '');

export function retargetLibraryImports(module: IModuleFile): void {
  const { library } = module.state;
  // A borrowed file reads the rest from the library: a second copy of a type is a second type
  const isBorrowed =
    library !== null && libraryOutPath(library, module.file) !== null;
  for (const statement of module.program.get('body')) {
    if (isLibraryLink(statement)) {
      splitLibraryLink(statement, module);
    } else if (isBorrowed && statement.isImportDeclaration()) {
      const target = resolveModule(module.file, statement.node.source.value);
      if (target !== null && !library.hookFiles.has(target)) {
        statement.node.source = t.stringLiteral(libraryHomeOf(target));
      }
    }
  }
}
