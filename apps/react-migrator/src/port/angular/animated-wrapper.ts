// Unwrap verified `createAnimatedComponent` so Angular emits the real class for AOT and @ViewChild
import type { NodePath } from '@babel/traverse';
import type {
  Declaration,
  Expression,
  ImportDeclaration,
  ImportSpecifier,
  Program,
  Statement,
  VariableDeclarator,
} from '@babel/types';
import {
  babelTypes as t,
  importedNameOf,
  resolveModule,
  type IReadFile,
} from '../../source-graph.ts';
import { namesIn } from '../vue-sfc/memo-deps.ts';
import { TYPE_ONLY } from '../vue-sfc/sfc-imports.ts';
import {
  isVerifiedAnimatedOwner,
  type IProvenance,
} from './animated-provenance.ts';

const CONST_KIND = 'const' as const;

type ILocalWrapper = {
  target: string;
  isExported: boolean;
  stmt: NodePath<Statement>;
  declarator: VariableDeclarator;
};

// Kept apart so conditional-branch matching does not inflate `unwrapAnimatedCall`
function unwrapConditionalTarget(
  expr: Expression,
  ctx: IProvenance,
): string | null {
  if (!t.isConditionalExpression(expr)) return null;
  const { consequent, alternate } = expr;
  if (t.isIdentifier(consequent) && t.isIdentifier(alternate)) return null;
  const left = t.isIdentifier(consequent)
    ? consequent.name
    : unwrapAnimatedCall(consequent, ctx);
  const right = t.isIdentifier(alternate)
    ? alternate.name
    : unwrapAnimatedCall(alternate, ctx);
  return left !== null && left === right ? left : null;
}

function unwrapAnimatedCall(expr: Expression, ctx: IProvenance): string | null {
  if (t.isLogicalExpression(expr, { operator: '??' })) {
    const left = unwrapAnimatedCall(expr.left, ctx);
    return left !== null && t.isIdentifier(expr.right, { name: left })
      ? left
      : null;
  }
  if (t.isConditionalExpression(expr)) {
    return unwrapConditionalTarget(expr, ctx);
  }
  if (!t.isCallExpression(expr) && !t.isOptionalCallExpression(expr)) {
    return null;
  }
  const { callee } = expr;
  if (
    (!t.isMemberExpression(callee, { computed: false }) &&
      !t.isOptionalMemberExpression(callee, { computed: false })) ||
    !t.isIdentifier(callee.property, { name: 'createAnimatedComponent' })
  ) {
    return null;
  }
  if (expr.arguments.length !== 1) return null;
  if (!isVerifiedAnimatedOwner(callee.object, ctx)) return null;
  const [arg] = expr.arguments;
  if (!t.isExpression(arg)) return null;
  return t.isIdentifier(arg) ? arg.name : unwrapAnimatedCall(arg, ctx);
}

function localWrapperOf(
  stmt: NodePath<Statement>,
  ctx: IProvenance,
): [string, ILocalWrapper] | null {
  const isExported = stmt.isExportNamedDeclaration();
  const node = isExported ? stmt.node.declaration : stmt.node;
  if (!t.isVariableDeclaration(node) || node.kind !== CONST_KIND) return null;
  if (node.declarations.length !== 1) return null;
  const [declarator] = node.declarations;
  if (!t.isIdentifier(declarator.id) || !declarator.init) return null;
  const target = unwrapAnimatedCall(declarator.init, ctx);
  if (target === null) return null;
  return [declarator.id.name, { target, isExported, stmt, declarator }];
}

function resolveChain(
  name: string,
  wrappers: ReadonlyMap<string, Pick<ILocalWrapper, 'target'>>,
): string {
  let current = name;
  const seen = new Set<string>();
  while (!seen.has(current)) {
    seen.add(current);
    const next = wrappers.get(current);
    if (!next) return current;
    current = next.target;
  }
  return name;
}

// Kept apart so declaration and specifier export branches each stay flat and readable
function recordDeclaredValueExports(
  declaration: Declaration,
  names: Map<string, string>,
): void {
  if (
    (t.isFunctionDeclaration(declaration) ||
      t.isClassDeclaration(declaration)) &&
    declaration.id
  ) {
    names.set(declaration.id.name, declaration.id.name);
    return;
  }
  if (!t.isVariableDeclaration(declaration)) return;
  for (const d of declaration.declarations) {
    if (t.isIdentifier(d.id)) names.set(d.id.name, d.id.name);
  }
}

function recordLocalValueExports(
  stmt: Statement,
  names: Map<string, string>,
): void {
  if (!t.isExportNamedDeclaration(stmt) || stmt.exportKind === TYPE_ONLY)
    return;
  if (stmt.declaration) {
    recordDeclaredValueExports(stmt.declaration, names);
    return;
  }
  if (stmt.source) return;
  for (const spec of stmt.specifiers.filter(t.isExportSpecifier)) {
    if (spec.exportKind === TYPE_ONLY) continue;
    if (!t.isIdentifier(spec.exported) || names.has(spec.local.name)) continue;
    names.set(spec.local.name, spec.exported.name);
  }
}

function exportedAnimatedTarget(
  body: Statement[],
  exportedName: string,
  resolvedFile: string,
  readFile: IReadFile,
): string | null {
  const exported = new Map<string, string>();
  for (const stmt of body) recordLocalValueExports(stmt, exported);
  const ctx: IProvenance = {
    scope: null,
    body,
    file: resolvedFile,
    readFile,
    seen: new Set(),
  };
  for (const stmt of body) {
    if (!t.isExportNamedDeclaration(stmt)) continue;
    const { declaration } = stmt;
    if (
      !t.isVariableDeclaration(declaration) ||
      declaration.kind !== CONST_KIND
    ) {
      continue;
    }
    const init = declaration.declarations.find(
      d => t.isIdentifier(d.id, { name: exportedName }) && d.init !== null,
    )?.init;
    if (!init) continue;
    const target = unwrapAnimatedCall(init, ctx);
    if (target !== null) {
      const targetExport = exported.get(target);
      if (targetExport !== undefined) return targetExport;
    }
  }
  return null;
}

function rewriteJsxRefs(
  program: NodePath<Program>,
  wrapperName: string,
  targetName: string,
): { allRewritten: boolean; changed: boolean } {
  const binding = program.scope.getBinding(wrapperName);
  if (!binding) return { allRewritten: false, changed: false };
  const targetBinding = program.scope.getBinding(targetName);
  let allRewritten = true;
  let changed = false;
  for (const ref of binding.referencePaths) {
    if (
      !ref.isJSXIdentifier() ||
      (targetBinding && ref.scope.getBinding(targetName) !== targetBinding)
    ) {
      allRewritten = false;
      continue;
    }
    ref.node.name = targetName;
    changed = true;
  }
  return { allRewritten, changed };
}

const MODULE_BINDING = 'module' as const;

function pruneOrphanedAliases(
  program: NodePath<Program>,
  candidates: Iterable<string>,
): void {
  program.scope.crawl();
  for (const name of candidates) {
    const binding = program.scope.getBinding(name);
    if (!binding || binding.referencePaths.length > 0) continue;
    if (!binding.path.isVariableDeclarator()) continue;
    const declPath = binding.path.parentPath;
    if (
      !declPath.isVariableDeclaration({ kind: CONST_KIND }) ||
      declPath.node.declarations.length !== 1 ||
      declPath.parentPath.isExportNamedDeclaration()
    ) {
      continue;
    }
    const { init } = binding.path.node;
    if (
      !t.isMemberExpression(init, { computed: false }) ||
      !t.isIdentifier(init.object) ||
      program.scope.getBinding(init.object.name)?.kind !== MODULE_BINDING
    ) {
      continue;
    }
    declPath.remove();
  }
}

function applyLocalWrapper(
  program: NodePath<Program>,
  name: string,
  entry: ILocalWrapper,
  local: ReadonlyMap<string, ILocalWrapper>,
): boolean {
  const target = resolveChain(entry.target, local);
  if (target === name || !program.scope.getBinding(target)) return false;
  const { allRewritten } = rewriteJsxRefs(program, name, target);
  if (!entry.isExported && allRewritten) {
    const candidates = entry.declarator.init
      ? namesIn(entry.declarator.init)
      : [];
    entry.stmt.remove();
    pruneOrphanedAliases(program, candidates);
  } else {
    entry.declarator.init = t.identifier(target);
  }
  return true;
}

function unwrapLocalWrappers(
  program: NodePath<Program>,
  file: string,
  readFile: IReadFile,
): boolean {
  const ctx: IProvenance = {
    scope: program.scope,
    body: program.node.body,
    file,
    readFile,
    seen: new Set(),
  };
  const local = new Map<string, ILocalWrapper>();
  for (const stmt of program.get('body')) {
    const found = localWrapperOf(stmt, ctx);
    if (found) local.set(found[0], found[1]);
  }
  let changed = false;
  for (const [name, entry] of local) {
    if (applyLocalWrapper(program, name, entry, local)) changed = true;
  }
  return changed;
}

function readExportedModule(
  file: string,
  source: string,
  readFile: IReadFile,
): { resolved: string; body: Statement[] } | null {
  if (!source.startsWith('.')) return null;
  const resolved = resolveModule(file, source);
  if (resolved === null) return null;
  try {
    return { resolved, body: readFile(resolved).program.body };
  } catch {
    return null;
  }
}

// Grouped into an options object to stay within the parameter limit
function rewriteImportedSpecifier({
  program,
  decl,
  spec,
  mod,
  readFile,
}: {
  program: NodePath<Program>;
  decl: ImportDeclaration;
  spec: ImportSpecifier;
  mod: { resolved: string; body: Statement[] };
  readFile: IReadFile;
}): boolean {
  const targetExport = exportedAnimatedTarget(
    mod.body,
    importedNameOf(spec),
    mod.resolved,
    readFile,
  );
  if (targetExport === null) return false;
  const existing = decl.specifiers.find(
    each => t.isImportSpecifier(each) && importedNameOf(each) === targetExport,
  );
  let targetLocal = existing ? existing.local.name : null;
  let added = false;
  if (targetLocal === null) {
    if (program.scope.hasBinding(targetExport)) return false;
    decl.specifiers.push(
      t.importSpecifier(t.identifier(targetExport), t.identifier(targetExport)),
    );
    targetLocal = targetExport;
    program.scope.crawl();
    added = true;
  }
  return rewriteJsxRefs(program, spec.local.name, targetLocal).changed || added;
}

function unwrapImportedWrappers(
  program: NodePath<Program>,
  file: string,
  readFile: IReadFile,
): boolean {
  let changed = false;
  for (const stmt of program.get('body')) {
    if (!stmt.isImportDeclaration()) continue;
    const mod = readExportedModule(file, stmt.node.source.value, readFile);
    if (!mod) continue;
    const specs = stmt.node.specifiers.filter(t.isImportSpecifier);
    for (const spec of specs) {
      if (
        rewriteImportedSpecifier({
          program,
          decl: stmt.node,
          spec,
          mod,
          readFile,
        })
      ) {
        changed = true;
      }
    }
  }
  return changed;
}

export function unwrapAngularAnimatedWrappers(
  program: NodePath<Program>,
  file: string,
  readFile: IReadFile,
): void {
  const localChanged = unwrapLocalWrappers(program, file, readFile);
  const importedChanged = unwrapImportedWrappers(program, file, readFile);
  if (localChanged || importedChanged) program.scope.crawl();
}
