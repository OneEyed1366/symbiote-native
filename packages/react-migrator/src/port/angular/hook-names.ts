// A package's own hooks take the name an Angular developer expects: `useX` is `injectX`
import type { NodePath } from '@babel/traverse';
import type { Program, Statement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { isHookName } from '../react-shapes.ts';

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

// Every identifier of a renamed hook, so its export keeps no old name behind
export function renameHooks(program: NodePath<Program>): void {
  program.scope.crawl();
  const shared = program.node.body.flatMap(sharedNames);
  const names = new Set(
    [...declaredHere(program), ...shared].filter(isHookName),
  );
  program.traverse({
    Identifier: path => {
      if (names.has(path.node.name))
        path.node.name = injectedHookName(path.node.name);
    },
  });
}
