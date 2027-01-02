import type { NodePath } from '@babel/traverse';
import type { Program, Statement } from '@babel/types';
import { babelTypes as t, parseSource } from '../source-graph.ts';

const KEY = 'key';
const PROPERTY = 'property';

function snapshotIdentifiers(program: NodePath<Program>) {
  const nodes = new Set<object>();
  const names = new Set<string>();
  program.traverse({
    Identifier(path) {
      if (path.node.start !== undefined) nodes.add(path.node);
      names.add(path.node.name);
    },
    JSXIdentifier(path) {
      if (path.node.start !== undefined) nodes.add(path.node);
      names.add(path.node.name);
    },
  });
  return { nodes, names };
}

function freshAlias(
  program: NodePath<Program>,
  local: string,
  taken: Set<string>,
  beforeNames: ReadonlySet<string>,
): string {
  let fresh = program.scope.generateUidIdentifier(local).name;
  let suffix = 1;
  while (taken.has(fresh) || beforeNames.has(fresh)) {
    fresh = `_${local}${suffix++}`;
  }
  taken.add(fresh);
  return fresh;
}

function aliasCollidingSpecifiers(
  program: NodePath<Program>,
  body: Statement[],
  taken: Set<string>,
  beforeNames: ReadonlySet<string>,
): Map<string, string> {
  const renames = new Map<string, string>();
  const specifiers = body.flatMap(statement =>
    t.isImportDeclaration(statement) ? statement.specifiers : [],
  );
  for (const specifier of specifiers) {
    const local = specifier.local.name;
    if (!taken.has(local)) {
      taken.add(local);
      continue;
    }
    const fresh = freshAlias(program, local, taken, beforeNames);
    specifier.local = t.identifier(fresh);
    renames.set(local, fresh);
  }
  return renames;
}

function isNonComputedKey(path: NodePath): boolean {
  const parent = path.parentPath;
  if (path.key !== KEY || !parent?.node) return false;
  if (t.isObjectProperty(parent.node) || t.isObjectMethod(parent.node)) {
    return !parent.node.computed;
  }
  return (
    parent.isTSPropertySignature() ||
    parent.isTSMethodSignature() ||
    parent.isClassMethod()
  );
}

function isSkippedReference(path: NodePath): boolean {
  const parent = path.parentPath;
  if (!parent?.node) return false;
  if (
    parent.isMemberExpression() &&
    path.key === PROPERTY &&
    !parent.node.computed
  )
    return true;
  if (isNonComputedKey(path)) {
    return !(parent.isObjectProperty() && parent.node.shorthand);
  }
  return (
    parent.isImportSpecifier() ||
    parent.isImportDefaultSpecifier() ||
    parent.isImportNamespaceSpecifier()
  );
}

// Import lines written as text; a local the module already declares takes an alias and
// only nodes absent from the module before the imports move to that alias
export function prependImports(
  program: NodePath<Program>,
  lines: string[],
): void {
  if (lines.length === 0) return;
  program.scope.crawl();
  const taken = new Set<string>(Object.keys(program.scope.bindings));
  for (const statement of program.node.body) {
    if (!t.isImportDeclaration(statement)) continue;
    for (const specifier of statement.specifiers)
      taken.add(specifier.local.name);
  }
  const { nodes: before, names: beforeNames } = snapshotIdentifiers(program);
  const parsed = parseSource(lines.join('\n'), 'imports.ts');
  const body = parsed.program.body;
  const renames = aliasCollidingSpecifiers(program, body, taken, beforeNames);
  program.unshiftContainer('body', body);
  if (renames.size > 0) {
    program.traverse({
      ObjectProperty(path) {
        const { node } = path;
        const key = node.key;
        if (!node.shorthand || !t.isIdentifier(key)) return;
        if (before.has(key) || !renames.has(key.name)) return;
        node.key = t.identifier(key.name);
        before.add(node.key);
      },
      'Identifier|JSXIdentifier'(path) {
        const { node } = path;
        if (!t.isIdentifier(node) && !t.isJSXIdentifier(node)) return;
        if (before.has(node) || isSkippedReference(path)) return;
        const next = renames.get(node.name);
        if (next !== undefined) node.name = next;
      },
    });
  }
  program.scope.crawl();
}
