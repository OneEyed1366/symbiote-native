// How a target spells the names a hand test imports from our port
import type { ImportDeclaration } from '@babel/types';
import { babelTypes as t, importedNameOf } from '../source-graph.ts';
import { injectedHookName } from '../port/angular/hook-names.ts';
import { isHookName } from '../port/react-shapes.ts';
import type { IDerivePlan } from './derive-walk.ts';

const SERVICE_NAME = /^(\w+)Service$/;

// One import specifier as the target spells it, its exported name first
export function spelledImport(
  imported: string,
  local: string,
  plan: IDerivePlan,
): string {
  // The angular copy exports every hook as `injectX`, a listed name wins over that
  const isHook = plan.hasInjectedHooks === true && isHookName(imported);
  const renamed =
    plan.renames[imported] ?? (isHook ? injectedHookName(imported) : undefined);
  if (renamed !== undefined) {
    return renamed === local ? local : `${renamed} as ${local}`;
  }
  const service = plan.hasInjectedHooks
    ? imported.replace(SERVICE_NAME, 'inject$1')
    : imported;
  // A service import left unaliased takes the new name for its uses too
  if (imported === local) return service;
  return service === local ? local : `${service} as ${local}`;
}

// The same for a specifier of an import: only a named one asks for a name other than its local one
export function spelledSpecifier(
  specifier: ImportDeclaration['specifiers'][number],
  plan: IDerivePlan,
): string {
  const { name } = specifier.local;
  const imported = t.isImportSpecifier(specifier)
    ? importedNameOf(specifier)
    : name;
  return spelledImport(imported, name, plan);
}
