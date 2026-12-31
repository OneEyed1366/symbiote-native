// A hook `react-native` ships is read from the adapter under the name the adapter gives it
import type { NodePath } from '@babel/traverse';
import type { ImportDeclaration, ImportSpecifier } from '@babel/types';
import { babelTypes as t, importedNameOf } from '../source-graph.ts';
import { TYPE_ONLY } from './vue-sfc/sfc-imports.ts';
import type { IHookTwin, IPackageState } from './vue-sfc/sfc-imports.ts';

const ANGULAR_CORE = '@angular/core';
const INJECT = 'inject';

type ITwinned = { specifier: ImportSpecifier; twin: IHookTwin };

function twinnedIn(
  declaration: ImportDeclaration,
  state: IPackageState,
): ITwinned[] {
  if (declaration.importKind === TYPE_ONLY) return [];
  return declaration.specifiers.flatMap(specifier => {
    if (!t.isImportSpecifier(specifier) || specifier.importKind === TYPE_ONLY)
      return [];
    const twin = state.hookTwins[importedNameOf(specifier)];
    const isShipped = twin !== undefined && state.adapterExports.has(twin.name);
    return isShipped ? [{ specifier, twin }] : [];
  });
}

// `useX()` becomes `inject(Service).field`, which only a call of the hook can be
function readFromService(
  specifier: ImportSpecifier,
  twin: IHookTwin & { field: string },
  declaration: NodePath<ImportDeclaration>,
): boolean {
  const references =
    declaration.scope.getBinding(specifier.local.name)?.referencePaths ?? [];
  const calls = references.map(each => each.parentPath);
  const isOnlyCalled = references.every(
    (each, at) =>
      calls[at]?.isCallExpression() && calls[at].node.callee === each.node,
  );
  if (!isOnlyCalled) return false;
  for (const call of calls) {
    const injected = t.callExpression(t.identifier(INJECT), [
      t.identifier(twin.name),
    ]);
    call?.replaceWith(t.memberExpression(injected, t.identifier(twin.field)));
  }
  return true;
}

// Run before the import moves to the adapter: a renamed specifier is then taken for a value of it
export function twinHooks(
  declaration: NodePath<ImportDeclaration>,
  state: IPackageState,
): void {
  const adapterImports = [];
  for (const { specifier, twin } of twinnedIn(declaration.node, state)) {
    if (twin.field === undefined) {
      specifier.imported = t.identifier(twin.name);
      continue;
    }
    const field = { ...twin, field: twin.field };
    if (!readFromService(specifier, field, declaration)) continue;
    declaration.node.specifiers = declaration.node.specifiers.filter(
      each => each !== specifier,
    );
    adapterImports.push(
      t.importDeclaration(
        [t.importSpecifier(t.identifier(twin.name), t.identifier(twin.name))],
        t.stringLiteral(state.adapterModule),
      ),
    );
  }
  if (adapterImports.length === 0) return;
  const core = t.importDeclaration(
    [t.importSpecifier(t.identifier(INJECT), t.identifier(INJECT))],
    t.stringLiteral(ANGULAR_CORE),
  );
  declaration.insertAfter([core, ...adapterImports]);
}
