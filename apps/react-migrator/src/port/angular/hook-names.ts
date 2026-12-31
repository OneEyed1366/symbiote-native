// A package's own hooks take the name an Angular developer expects: `useX` is `injectX`
import type { NodePath } from '@babel/traverse';
import type { Identifier, Program, Statement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { isHookName, TYPE_ONLY } from '../react-shapes.ts';

const HOOK_PREFIX = /^use/;
const OWN_MODULE = '.';

// What the package's other files see: a re-export or an import of one of its own modules
function sharedNames(statement: Statement): string[] {
  const isModuleLink =
    t.isImportDeclaration(statement) || t.isExportNamedDeclaration(statement);
  if (!isModuleLink || !statement.source?.value.startsWith(OWN_MODULE))
    return [];
  return (statement.specifiers ?? []).flatMap(specifier => {
    if (t.isImportSpecifier(specifier))
      return t.isIdentifier(specifier.imported)
        ? [specifier.imported.name]
        : [];
    return t.isExportSpecifier(specifier) ? [specifier.local.name] : [];
  });
}

function declaredHere(program: NodePath<Program>): string[] {
  return Object.keys(program.scope.bindings).filter(name => {
    const kind = program.scope.getBinding(name)?.kind;
    return kind !== 'module';
  });
}

export const injectedHookName = (name: string): string =>
  name.replace(HOOK_PREFIX, 'inject');

function isUncomputedKey(path: NodePath<Identifier>): boolean {
  const KEY = 'key';
  const parent = path.parentPath;
  if (path.key !== KEY) return false;
  if (t.isObjectProperty(parent.node) || t.isObjectMethod(parent.node))
    return !parent.node.computed;
  return parent.isTSPropertySignature() || parent.isTSMethodSignature();
}

function renameHookIdentifier(
  path: NodePath<Identifier>,
  names: ReadonlySet<string>,
): void {
  const name = path.node.name;
  if (!names.has(name)) return;
  if (isUncomputedKey(path)) {
    const parent = path.parentPath;
    if (parent.isObjectProperty() && parent.node.shorthand) {
      parent.node.key = t.identifier(name);
      parent.node.shorthand = false;
    }
    return;
  }
  const parent = path.parentPath;
  if (parent.isImportSpecifier() && path.key === 'imported') {
    const declaration = parent.parentPath.node;
    if (!t.isImportDeclaration(declaration)) return;
    if (!declaration.source.value.startsWith(OWN_MODULE)) return;
  }
  path.node.name = injectedHookName(name);
}

// Every identifier of a renamed hook, so its export keeps no old name behind
export function renameHooks(program: NodePath<Program>): void {
  program.scope.crawl();
  const shared = program.node.body.flatMap(sharedNames);
  const names = new Set(
    [...declaredHere(program), ...shared].filter(isHookName),
  );
  program.traverse({
    Identifier: path => renameHookIdentifier(path, names),
    ExportNamedDeclaration(path) {
      const { source, specifiers, exportKind } = path.node;
      if (
        source?.value !== '@symbiote-native/reanimated/angular' ||
        exportKind === TYPE_ONLY
      )
        return;
      for (const specifier of specifiers) {
        if (
          !t.isExportSpecifier(specifier) ||
          specifier.exportKind === TYPE_ONLY
        )
          continue;
        const { exported } = specifier;
        if (t.isIdentifier(exported) && isHookName(exported.name))
          specifier.exported = t.identifier(injectedHookName(exported.name));
      }
      path.skip();
    },
  });
}
