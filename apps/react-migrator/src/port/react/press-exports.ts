import type { NodePath } from '@babel/traverse';
import type { File, Function as BabelFunction, Program } from '@babel/types';
import {
  DEFAULT_EXPORT,
  babelTypes as t,
  resolveModule,
  someNode,
} from '../../source-graph.ts';
import type { IPackageState } from '../vue-sfc/package-state.ts';

export const exportKey = (file: string, name: string) => `${file}\0${name}`;

function findReexport(
  ast: File,
  exported: string,
): { source: string; local: string } | null {
  for (const stmt of ast.program.body) {
    if (!t.isExportNamedDeclaration(stmt) || !stmt.source) continue;
    for (const spec of stmt.specifiers) {
      if (!t.isExportSpecifier(spec)) continue;
      const out = t.isIdentifier(spec.exported)
        ? spec.exported.name
        : spec.exported.value;
      if (out === exported)
        return { source: stmt.source.value, local: spec.local.name };
    }
  }
  return null;
}

export function resolveReexportKey(
  file: string,
  exported: string,
  readFile: IPackageState['readFile'],
  depth = 0,
): string | null {
  if (depth > 4) return null;
  let ast: File;
  try {
    ast = readFile(file);
  } catch {
    return null;
  }
  const hit = findReexport(ast, exported);
  if (!hit) return exportKey(file, exported);
  const next = resolveModule(file, hit.source);
  if (!next) return null;
  return (
    resolveReexportKey(next, hit.local, readFile, depth + 1) ??
    exportKey(next, hit.local)
  );
}

// Kept apart so `componentExportNames` stays readable: one check per export form
function declaresLocal(
  stmt: import('@babel/types').ExportNamedDeclaration,
  name: string,
): boolean {
  const { declaration } = stmt;
  if (t.isFunctionDeclaration(declaration))
    return declaration.id?.name === name;
  if (!t.isVariableDeclaration(declaration)) return false;
  return declaration.declarations.some(d => t.isIdentifier(d.id, { name }));
}

export function componentExportNames(
  fn: NodePath<BabelFunction>,
  program: NodePath<Program>,
): string[] {
  let local: string | undefined;
  if (fn.isFunctionDeclaration()) local = fn.node.id?.name;
  const parent = fn.parentPath;
  if (!local && parent.isVariableDeclarator() && t.isIdentifier(parent.node.id))
    local = parent.node.id.name;
  if (!local) return [];
  const name = local;
  const names: string[] = [];
  for (const stmt of program.node.body) {
    if (t.isExportNamedDeclaration(stmt) && declaresLocal(stmt, name))
      names.push(name);
    else if (
      t.isExportDefaultDeclaration(stmt) &&
      someNode(stmt.declaration, node => t.isIdentifier(node, { name }))
    )
      names.push(DEFAULT_EXPORT);
  }
  return names;
}
