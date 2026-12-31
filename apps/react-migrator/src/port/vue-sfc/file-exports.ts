import type { ExportNamedDeclaration, ExportSpecifier } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { PORT_TARGET } from '../targets.ts';
import type { IFileExports } from './package-state.ts';
import { RUNE_EXTENSION, TYPE_ONLY } from './sfc-imports.ts';
import { TS_EXTENSION } from './sites.ts';
import type { IFileScope } from './sites.ts';
import { declaredName } from './statements.ts';

// Kept apart from `port-file.ts` so export scanning and SFC path tracking stay in one module
const RUNE_MODULE = RUNE_EXTENSION.slice(0, -TS_EXTENSION.length);

function recordSpecifier(
  specifier: ExportSpecifier,
  isTypeStatement: boolean,
  sfcPath: string | undefined,
  into: IFileExports,
): void {
  if (!t.isIdentifier(specifier.exported)) return;
  const name = specifier.exported.name;
  if (sfcPath !== undefined) {
    into.components.push(name);
    (into.componentFiles ??= {})[name] = sfcPath;
    return;
  }
  if (isTypeStatement || specifier.exportKind === TYPE_ONLY)
    into.types.push(name);
  else into.values.push(name);
}

function addExportedNames(
  statement: ExportNamedDeclaration,
  into: IFileExports,
  sfcExtension: string,
): void {
  const { declaration, source } = statement;
  const isTypeStatement = statement.exportKind === TYPE_ONLY;
  if (declaration) {
    const isType =
      t.isTSTypeAliasDeclaration(declaration) ||
      t.isTSInterfaceDeclaration(declaration);
    const names = t.isVariableDeclaration(declaration)
      ? Object.keys(t.getOuterBindingIdentifiers(declaration))
      : declaredName(statement)
          .split(',')
          .filter(name => name !== '');
    (isType || isTypeStatement ? into.types : into.values).push(...names);
    return;
  }
  const from = source?.value ?? '';
  const sfcPath =
    from.endsWith(sfcExtension) && !from.endsWith(RUNE_MODULE)
      ? from.replace(/^\.\//, '')
      : undefined;
  for (const specifier of statement.specifiers) {
    if (t.isExportSpecifier(specifier))
      recordSpecifier(specifier, isTypeStatement, sfcPath, into);
  }
}

export function fileExports(scope: IFileScope): IFileExports {
  const exported: IFileExports = { values: [], types: [], components: [] };
  if (scope.run.defaultStatics)
    exported.defaultStatics = scope.run.defaultStatics;
  const { program } = scope.run;
  for (const statement of program.node.body) {
    if (
      t.isExportDefaultDeclaration(statement) &&
      statement.declaration.extra?.forwardsHost === true
    )
      exported.forwardsDefaultHost = true;
    if (t.isExportNamedDeclaration(statement))
      addExportedNames(statement, exported, scope.state.sfcExtension);
  }
  exported.values = exported.values.filter(name => !scope.internals.has(name));
  exported.types = exported.types.filter(name => !scope.internals.has(name));
  if (scope.state.target === PORT_TARGET.svelte) {
    exported.componentValues = exported.values.filter(name =>
      scope.localComponents.has(name),
    );
  }
  return exported;
}
