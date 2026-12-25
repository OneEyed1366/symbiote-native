// Типы и type re-export'ы из `.d.ts` рядом с `.js` дополняют порт AST до разбора модулей
import { existsSync } from 'node:fs';
import { join, sep } from 'node:path';
import type {
  ClassDeclaration,
  Declaration,
  ExportNamedDeclaration,
  File,
  ImportDeclaration,
  Node,
  Program,
  Statement,
  TSType,
} from '@babel/types';
import { babelTypes as t, parseFile, resolveModule } from '../source-graph.ts';
import { namesIn } from './vue-sfc/memo-deps.ts';
import { TYPE_ONLY, isComponentName, isHookName } from './react-shapes.ts';
import {
  mergeClassTypes,
  mergeFnTypes,
  typeModuleLooseBindings,
  typeUntypedLocals,
} from './dts-sibling-members.ts';
import { finishSiblingTypes, inlineDtsConstTypes } from './dts-type-finish.ts';

type ITypeEntry = { statement: Statement; exported: boolean; name: string };
type IBucket = {
  localTypes: Map<string, ITypeEntry>;
  exportedTypes: ITypeEntry[];
  classes: Map<string, ClassDeclaration>;
  values: Map<string, Node>;
  imports: Map<string, ImportDeclaration>;
  reExports: ExportNamedDeclaration[];
};

const innerOf = (statement: Statement): Node => {
  if (t.isExportNamedDeclaration(statement))
    return statement.declaration ?? statement;
  if (t.isExportDefaultDeclaration(statement)) return statement.declaration;
  return statement;
};

function bindingNamesOf(decl: Node): string[] {
  if (t.isFunctionDeclaration(decl)) return decl.id ? [decl.id.name] : [];
  if (t.isClassDeclaration(decl)) return decl.id ? [decl.id.name] : [];
  if (!t.isVariableDeclaration(decl)) return [];
  return decl.declarations.flatMap(item =>
    Object.keys(t.getBindingIdentifiers(item.id)),
  );
}

function topLevelBindings(program: Program): Set<string> {
  const lists = program.body.map(statement => {
    if (t.isImportDeclaration(statement))
      return statement.specifiers.map(s => s.local.name);
    return bindingNamesOf(innerOf(statement));
  });
  return new Set(lists.flat());
}

function declaredTypeNames(program: Program): Set<string> {
  const found = new Set<string>();
  for (const statement of program.body) {
    const inner = innerOf(statement);
    if (t.isTSTypeAliasDeclaration(inner)) found.add(inner.id.name);
    else if (t.isTSInterfaceDeclaration(inner)) found.add(inner.id.name);
  }
  return found;
}

function exportedNamesIn(program: Program): Set<string> {
  const lists = program.body.flatMap(statement => {
    if (t.isExportDefaultDeclaration(statement)) return [['default']];
    if (!t.isExportNamedDeclaration(statement)) return [[]];
    if (statement.exportKind === TYPE_ONLY) return [[]];
    const named = statement.specifiers.flatMap(spec => {
      if (!t.isExportSpecifier(spec) || !t.isIdentifier(spec.exported))
        return [];
      return spec.exportKind === TYPE_ONLY ? [] : [spec.exported.name];
    });
    return [[...named, ...bindingNamesOf(innerOf(statement))]];
  });
  return new Set(lists.flat());
}

function enumAlias(
  node: Extract<Node, { type: 'TSEnumDeclaration' }>,
  exported: boolean,
): Statement {
  const values = node.members.flatMap(member => {
    if (!t.isTSEnumMember(member) || !member.initializer) return [];
    const init = member.initializer;
    return t.isStringLiteral(init) || t.isNumericLiteral(init)
      ? [t.tsLiteralType(t.cloneNode(init, true))]
      : [];
  });
  const alias = t.tsTypeAliasDeclaration(
    t.identifier(node.id.name),
    null,
    values.length > 0 ? t.tsUnionType(values) : t.tsNeverKeyword(),
  );
  return exported ? t.exportNamedDeclaration(alias, [], null) : alias;
}

function recordTypeDecl(
  inner: Declaration,
  exported: boolean,
  outer: Statement,
  bucket: IBucket,
): boolean {
  if (t.isTSTypeAliasDeclaration(inner) || t.isTSInterfaceDeclaration(inner)) {
    const entry = { statement: outer, exported, name: inner.id.name };
    bucket.localTypes.set(entry.name, entry);
    if (exported) bucket.exportedTypes.push(entry);
    return true;
  }
  if (!t.isTSEnumDeclaration(inner)) return false;
  const entry = { statement: outer, exported, name: inner.id.name };
  bucket.localTypes.set(entry.name, entry);
  if (exported) bucket.exportedTypes.push(entry);
  return true;
}

function recordValueDecl(inner: Declaration, bucket: IBucket): void {
  if (t.isClassDeclaration(inner) && inner.id)
    bucket.classes.set(inner.id.name, inner);
  else if (t.isFunctionDeclaration(inner) && inner.id)
    bucket.values.set(inner.id.name, inner);
  else if (t.isVariableDeclaration(inner)) {
    for (const decl of inner.declarations)
      if (t.isIdentifier(decl.id)) bucket.values.set(decl.id.name, decl);
  }
}

function collectDts(dts: File): IBucket {
  const bucket: IBucket = {
    localTypes: new Map(),
    exportedTypes: [],
    classes: new Map(),
    values: new Map(),
    imports: new Map(),
    reExports: [],
  };
  for (const statement of dts.program.body) {
    if (t.isImportDeclaration(statement)) {
      for (const spec of statement.specifiers)
        bucket.imports.set(spec.local.name, statement);
      continue;
    }
    if (t.isExportNamedDeclaration(statement) && statement.source) {
      bucket.reExports.push(statement);
      continue;
    }
    const inner = innerOf(statement);
    if (!t.isDeclaration(inner)) continue;
    const isNamedExport = t.isExportNamedDeclaration(statement);
    const exported = isNamedExport && Boolean(statement.declaration);
    if (recordTypeDecl(inner, exported, statement, bucket)) continue;
    recordValueDecl(inner, bucket);
  }
  return bucket;
}

function mergeStatementFns(
  statement: Statement,
  values: Map<string, Node>,
): TSType[] {
  const inner = innerOf(statement);
  if (t.isFunctionDeclaration(inner)) {
    const from = inner.id ? values.get(inner.id.name) : undefined;
    return mergeFnTypes(inner, from);
  }
  if (!t.isVariableDeclaration(inner)) return [];
  const out: TSType[] = [];
  for (const decl of inner.declarations) {
    if (!t.isIdentifier(decl.id) || !decl.init) continue;
    if (
      t.isArrowFunctionExpression(decl.init) ||
      t.isFunctionExpression(decl.init)
    )
      out.push(...mergeFnTypes(decl.init, values.get(decl.id.name)));
  }
  return out;
}

function aliasStatement(entry: ITypeEntry, exported: boolean): Statement {
  const inner = innerOf(entry.statement);
  if (t.isTSEnumDeclaration(inner)) return enumAlias(inner, exported);
  if (!t.isDeclaration(inner)) return entry.statement;
  const cloned = t.cloneNode(inner, true);
  return exported ? t.exportNamedDeclaration(cloned, [], null) : cloned;
}

function statementForType(
  entry: ITypeEntry,
  bound: ReadonlySet<string>,
  allowExport = true,
): Statement {
  const enumClashes =
    t.isTSEnumDeclaration(innerOf(entry.statement)) && bound.has(entry.name);
  return aliasStatement(entry, !enumClashes && entry.exported && allowExport);
}

function allNamesOf(nodes: readonly Node[]): Set<string> {
  const names = new Set<string>();
  for (const node of nodes) for (const name of namesIn(node)) names.add(name);
  return names;
}

type IClosureInput = {
  bucket: IBucket;
  seed: readonly TSType[];
  existing: ReadonlySet<string>;
  bound: ReadonlySet<string>;
  includeAllExported: boolean;
};

function pullNeededTypes(
  input: IClosureInput,
  needed: Set<string>,
  chosen: Map<string, Statement>,
): boolean {
  const { bucket, existing, bound } = input;
  let grew = false;
  for (const [name, entry] of bucket.localTypes) {
    const isNew = !chosen.has(name) && !existing.has(name) && needed.has(name);
    if (!isNew) continue;
    chosen.set(name, statementForType(entry, bound, input.includeAllExported));
    for (const ref of allNamesOf([entry.statement])) needed.add(ref);
    grew = true;
  }
  return grew;
}

function collectTypeClosure(input: IClosureInput): Statement[] {
  const { bucket, seed, existing, bound, includeAllExported } = input;
  const chosen = new Map<string, Statement>();
  for (const entry of includeAllExported ? bucket.exportedTypes : []) {
    if (!existing.has(entry.name))
      chosen.set(entry.name, statementForType(entry, bound));
  }
  const needed = allNamesOf([...chosen.values(), ...seed]);
  while (pullNeededTypes(input, needed, chosen)) {
    // Keep pulling local aliases until no new reference appears
  }
  return [...chosen.values()];
}

function addNeededImports(
  program: Program,
  imports: Map<string, ImportDeclaration>,
  typeStatements: readonly Statement[],
  seed: readonly TSType[],
): void {
  const needed = allNamesOf([...typeStatements, ...seed, ...program.body]);
  const bound = topLevelBindings(program);
  const added: ImportDeclaration[] = [];
  for (const [name, node] of imports) {
    if (!needed.has(name) || bound.has(name)) continue;
    const spec = node.specifiers.find(item => item.local.name === name);
    if (!spec) continue;
    const cloned = t.cloneNode(spec, true);
    if (t.isImportSpecifier(cloned)) cloned.importKind = 'value';
    const decl = t.importDeclaration([cloned], t.cloneNode(node.source, true));
    decl.importKind = TYPE_ONLY;
    added.push(decl);
    bound.add(name);
  }
  if (added.length > 0) program.body.unshift(...added);
}

function addBarrelTypeExports(
  program: Program,
  reExports: readonly ExportNamedDeclaration[],
): void {
  const exported = exportedNamesIn(program);
  for (const reExport of reExports) {
    if (!reExport.source) continue;
    const specs = reExport.specifiers.flatMap(spec => {
      if (!t.isExportSpecifier(spec) || !t.isIdentifier(spec.exported))
        return [];
      const name = spec.exported.name;
      if (exported.has(name)) return [];
      exported.add(name);
      const item = t.exportSpecifier(
        t.cloneNode(spec.local, true),
        t.cloneNode(spec.exported, true),
      );
      item.exportKind = 'value';
      return [item];
    });
    if (specs.length === 0) continue;
    const node = t.exportNamedDeclaration(
      null,
      specs,
      t.cloneNode(reExport.source, true),
      null,
    );
    node.exportKind = TYPE_ONLY;
    program.body.push(node);
  }
}

function mergePackageClasses(
  program: Program,
  classes: Map<string, ClassDeclaration>,
): TSType[] {
  const only = classes.size === 1 ? [...classes.values()][0] : undefined;
  const out: TSType[] = [];
  for (const statement of program.body) {
    const inner = innerOf(statement);
    if (!t.isClassDeclaration(inner)) continue;
    let source = inner.id ? classes.get(inner.id.name) : undefined;
    if (!source && !inner.id) source = only;
    if (source) out.push(...mergeClassTypes(inner, source));
  }
  return out;
}

export function siblingDtsDependencies(file: string): string[] {
  if (!file.endsWith('.js')) return [];
  const dtsFile = file.replace(/\.js$/, '.d.ts');
  if (!existsSync(dtsFile)) return [];
  const specs = new Set<string>();
  for (const statement of parseFile(dtsFile).program.body) {
    if (
      (t.isImportDeclaration(statement) ||
        t.isExportAllDeclaration(statement) ||
        t.isExportNamedDeclaration(statement)) &&
      statement.source &&
      statement.source.value.startsWith('.')
    ) {
      specs.add(statement.source.value);
    }
  }
  return [...specs].flatMap(spec => {
    const target = resolveModule(file, spec);
    return target ? [target] : [];
  });
}

type IReExportTypeRef = { source: string; name: string; local: string };

function reExportedTypeRefs(
  statement: Statement,
  needed: Set<string>,
  bound: Set<string>,
): IReExportTypeRef[] {
  if (!t.isExportNamedDeclaration(statement) || !statement.source) return [];
  const refs: IReExportTypeRef[] = [];
  for (const spec of statement.specifiers) {
    if (!t.isExportSpecifier(spec) || !t.isIdentifier(spec.exported)) continue;
    const name = spec.exported.name;
    if (!needed.has(name) || bound.has(name)) continue;
    bound.add(name);
    refs.push({ source: statement.source.value, name, local: spec.local.name });
  }
  return refs;
}

function starModuleNames(target: string): Set<string> {
  const names = new Set<string>();
  for (const statement of parseFile(target).program.body) {
    if (!t.isExportNamedDeclaration(statement)) continue;
    for (const name of bindingNamesOf(innerOf(statement))) names.add(name);
    for (const spec of statement.specifiers) {
      if (t.isExportSpecifier(spec) && t.isIdentifier(spec.exported))
        names.add(spec.exported.name);
    }
  }
  return names;
}

function starReExportedRefs(
  statement: Statement,
  file: string,
  needed: Set<string>,
  bound: Set<string>,
): IReExportTypeRef[] {
  if (!t.isExportAllDeclaration(statement)) return [];
  const target = resolveModule(file, statement.source.value);
  if (!target) return [];
  const refs: IReExportTypeRef[] = [];
  for (const name of starModuleNames(target)) {
    if (!needed.has(name) || bound.has(name)) continue;
    bound.add(name);
    refs.push({ source: statement.source.value, name, local: name });
  }
  return refs;
}

function addReExportedTypeImports(
  program: Program,
  typeStatements: readonly Statement[],
  file: string,
): void {
  const needed = allNamesOf(typeStatements);
  const bound = topLevelBindings(program);
  const refs = program.body.flatMap(statement => [
    ...reExportedTypeRefs(statement, needed, bound),
    ...starReExportedRefs(statement, file, needed, bound),
  ]);
  const bySource = new Map<string, ImportDeclaration['specifiers']>();
  for (const ref of refs) {
    const list = bySource.get(ref.source) ?? [];
    list.push(
      t.importSpecifier(t.identifier(ref.name), t.identifier(ref.local)),
    );
    bySource.set(ref.source, list);
  }
  for (const [source, specs] of bySource) {
    const decl = t.importDeclaration(specs, t.stringLiteral(source));
    decl.importKind = TYPE_ONLY;
    program.body.unshift(decl);
  }
}

function hasRootComponent(
  program: Program,
  values: ReadonlyMap<string, Node>,
): boolean {
  return program.body.some(statement => {
    const inner = innerOf(statement);
    if (!t.isFunctionDeclaration(inner) || !inner.id) return false;
    return (
      values.has(inner.id.name) &&
      !isHookName(inner.id.name) &&
      isComponentName(inner.id.name)
    );
  });
}

// Kept apart so the entry guard reads first: merging declarations, then finishing types
function mergeDtsIntoProgram(
  ast: File,
  bucket: IBucket,
  isSibling: boolean,
  file: string,
): void {
  const { program } = ast;
  const mergedTypes = [
    ...program.body.flatMap(statement =>
      mergeStatementFns(statement, bucket.values),
    ),
    ...mergePackageClasses(program, bucket.classes),
  ];
  if (isSibling) typeUntypedLocals(program);
  else typeModuleLooseBindings(program);
  const typeStatements = collectTypeClosure({
    bucket,
    seed: mergedTypes,
    existing: declaredTypeNames(program),
    bound: topLevelBindings(program),
    includeAllExported: isSibling,
  });
  if (typeStatements.length > 0) program.body.push(...typeStatements);
  if (isSibling) finishSiblingTypes(ast, typeStatements, bucket.values);
  else inlineDtsConstTypes(ast, bucket.values);
  addNeededImports(program, bucket.imports, typeStatements, mergedTypes);
  if (!isSibling) return;
  addBarrelTypeExports(program, bucket.reExports);
  addReExportedTypeImports(program, typeStatements, file);
}

export function mergeSiblingDeclarations(
  file: string,
  ast: File,
  rootDir?: string,
): boolean {
  if (!file.endsWith('.js')) return false;
  const siblingDts = file.replace(/\.js$/, '.d.ts');
  const rootDts = rootDir ? join(rootDir, 'index.d.ts') : '';
  const isSibling = existsSync(siblingDts);
  const inRoot = rootDir !== undefined && file.startsWith(rootDir + sep);
  if (!isSibling && (!inRoot || !existsSync(rootDts))) return false;
  const { program } = ast;
  if (program.extra?.__dtsMerged) return false;
  const bucket = collectDts(parseFile(isSibling ? siblingDts : rootDts));
  if (!isSibling && !hasRootComponent(program, bucket.values)) return false;
  program.extra = { ...program.extra, __dtsMerged: true };
  mergeDtsIntoProgram(ast, bucket, isSibling, file);
  return true;
}
