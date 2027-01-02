// Pairs upstream `.d.ts` public declarations onto ported JS modules
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import ts from 'typescript';
import { DEFAULT_EXPORT, resolveModule } from '../source-graph.ts';
import { parse } from './public-class-fields.ts';
import { relativeSpecifier } from './vue-sfc/sfc-imports.ts';
import type { IPortedFile } from './vue-sfc/port-file.ts';

const DECLARATION_FILE = '.d.ts';

// Carried scripts and generated support files have no component or ledger entries
export const plainFile = (
  outPath: string,
  moduleCode: string,
): IPortedFile => ({
  outPath,
  moduleCode,
  sfcs: [],
  exports: { values: [], types: [], components: [] },
  entries: [],
  runtime: new Set(),
});

function variableNames(source: ts.SourceFile) {
  const names = new Set<string>();
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    if (
      !statement.modifiers?.some(
        modifier => modifier.kind === ts.SyntaxKind.ExportKeyword,
      )
    )
      continue;
    for (const binding of statement.declarationList.declarations) {
      if (ts.isIdentifier(binding.name)) names.add(binding.name.text);
    }
  }
  return names;
}

function namedValueExports(
  statement: ts.ExportDeclaration,
  names: Set<string>,
) {
  const clause = statement.exportClause;
  if (statement.isTypeOnly || !clause || !ts.isNamedExports(clause)) return [];
  return clause.elements.filter(
    item => !item.isTypeOnly && names.has(item.name.text),
  );
}

// `export let X = class {}` gives consumers a constructor but no instance type
function reexportedVariables(
  file: string,
  code: string,
  classes: Set<string>,
): string[] {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest);
  return source.statements.flatMap(statement => {
    if (!ts.isExportDeclaration(statement)) return [];
    const { moduleSpecifier } = statement;
    if (!moduleSpecifier || !ts.isStringLiteral(moduleSpecifier)) return [];
    const matches = namedValueExports(statement, classes);
    if (!matches.length) return [];
    const target = resolveModule(file, moduleSpecifier.text);
    if (!target) return [];
    const variables = variableNames(
      parse(target, readFileSync(target, 'utf8')),
    );
    return matches
      .filter(item => variables.has(item.propertyName?.text ?? item.name.text))
      .map(item => item.name.text);
  });
}

function defaultReExportFrom(statement: ts.Statement): string | null {
  if (!ts.isExportDeclaration(statement)) return null;
  const clause = statement.exportClause;
  if (!clause || !ts.isNamedExports(clause)) return null;
  const isDefault = clause.elements.some(
    item =>
      item.name.text === DEFAULT_EXPORT &&
      (item.propertyName?.text ?? DEFAULT_EXPORT) === DEFAULT_EXPORT,
  );
  const spec = statement.moduleSpecifier;
  if (!isDefault || !spec || !ts.isStringLiteral(spec)) return null;
  return spec.text;
}

function exportedValueNames(statement: ts.Statement): string[] {
  if (ts.isExportDeclaration(statement)) {
    if (
      statement.isTypeOnly ||
      !statement.exportClause ||
      !ts.isNamedExports(statement.exportClause)
    )
      return [];
    return statement.exportClause.elements.flatMap(item =>
      item.isTypeOnly ? [] : [item.name.text],
    );
  }
  if (ts.isClassDeclaration(statement) || ts.isFunctionDeclaration(statement)) {
    const isExported = statement.modifiers?.some(
      modifier => modifier.kind === ts.SyntaxKind.ExportKeyword,
    );
    return isExported && statement.name ? [statement.name.text] : [];
  }
  return [];
}

function exportedTypeNames(statement: ts.Statement): string[] {
  if (
    ts.isInterfaceDeclaration(statement) ||
    ts.isTypeAliasDeclaration(statement)
  ) {
    const isExported = statement.modifiers?.some(
      modifier => modifier.kind === ts.SyntaxKind.ExportKeyword,
    );
    return isExported ? [statement.name.text] : [];
  }
  if (
    !ts.isExportDeclaration(statement) ||
    !statement.exportClause ||
    !ts.isNamedExports(statement.exportClause)
  )
    return [];
  return statement.exportClause.elements.map(item => item.name.text);
}

// A default component whose `.d.ts` also names its class: export the default value by name
function namedValueFromDefault(port: IPortedFile, name: string): string | null {
  if (!port.moduleCode) return null;
  const entry = parse(port.outPath, port.moduleCode);
  if (entry.statements.some(s => exportedValueNames(s).includes(name)))
    return '';
  for (const statement of entry.statements) {
    if (
      ts.isExportAssignment(statement) &&
      ts.isIdentifier(statement.expression)
    ) {
      const local = statement.expression.text;
      const spec = local === name ? local : `${local} as ${name}`;
      return `export { ${spec} };`;
    }
    const from = defaultReExportFrom(statement);
    if (from !== null)
      return `export { ${DEFAULT_EXPORT} as ${name} } from '${from}';`;
  }
  return null;
}

function typeDefaultObject(
  port: IPortedFile,
  specifier: string,
  exported: string,
): boolean {
  const code = port.moduleCode;
  if (!code) return false;
  const entry = parse(port.outPath, code);
  const assignment = entry.statements.find(ts.isExportAssignment);
  if (!assignment || !ts.isObjectLiteralExpression(assignment.expression))
    return false;
  let name = 'defaultExport';
  while (code.includes(name)) name += '_';
  const type = `typeof import('${specifier}').${exported}`;
  const start = assignment.getStart(entry);
  const value = code.slice(
    assignment.expression.getStart(entry),
    assignment.expression.end,
  );
  port.moduleCode = `${code.slice(0, start)}const ${name}: ${type} = ${value};\nexport default ${name};${code.slice(assignment.end)}`;
  return true;
}

const ITEM_LIVE = 'live' as const;
const ITEM_VALUE = 'value' as const;
const ITEM_NAME = 'name' as const;

type ITypeDeclItem =
  | { kind: typeof ITEM_LIVE; name: string }
  | { kind: typeof ITEM_VALUE; line: string }
  | { kind: typeof ITEM_NAME; name: string; isClass: boolean };

function typeDeclItem(
  statement: ts.Statement,
  port: IPortedFile,
  present: ReadonlySet<string>,
): ITypeDeclItem | null {
  const isType =
    ts.isInterfaceDeclaration(statement) ||
    ts.isTypeAliasDeclaration(statement) ||
    ts.isClassDeclaration(statement);
  if (!isType || statement.name === undefined) return null;
  const isExported = statement.modifiers?.some(
    modifier => modifier.kind === ts.SyntaxKind.ExportKeyword,
  );
  if (!isExported) return null;
  const name = statement.name.text;
  const isClass = ts.isClassDeclaration(statement);
  if (present.has(name)) return isClass ? { kind: ITEM_LIVE, name } : null;
  if (isClass) {
    const asValue = namedValueFromDefault(port, name);
    if (asValue === '') return null;
    if (asValue !== null) return { kind: ITEM_VALUE, line: asValue };
  }
  return { kind: ITEM_NAME, name, isClass };
}

function starExportedSources(
  file: string,
  statements: readonly ts.Statement[],
  visited = new Set<string>(),
): Map<string, string> {
  const sources = new Map<string, string>();
  if (visited.has(file)) return sources;
  visited.add(file);
  for (const statement of statements) {
    if (
      !ts.isExportDeclaration(statement) ||
      statement.isTypeOnly ||
      statement.exportClause
    )
      continue;
    const moduleSpecifier = statement.moduleSpecifier;
    if (!moduleSpecifier || !ts.isStringLiteral(moduleSpecifier)) continue;
    const spec = moduleSpecifier.text;
    const target = resolveModule(file, spec);
    if (!target) continue;
    const source = parse(target, readFileSync(target, 'utf8'));
    const exported = [
      ...variableNames(source),
      ...source.statements.flatMap(stmt => [
        ...exportedValueNames(stmt),
        ...exportedTypeNames(stmt),
      ]),
    ];
    for (const name of exported) sources.set(name, spec);
    for (const [name, from] of starExportedSources(
      target,
      source.statements,
      visited,
    )) {
      sources.set(name, from);
    }
  }
  return sources;
}

// A live class export already declares the instance type
function declarationNames(
  source: ts.SourceFile,
  port: IPortedFile,
  file: string,
) {
  const entry = port.moduleCode ? parse(port.outPath, port.moduleCode) : null;
  const statements = entry?.statements ?? [];
  const inModule = statements.flatMap(statement => [
    ...exportedValueNames(statement),
    ...exportedTypeNames(statement),
  ]);
  const starSources = starExportedSources(file, statements);
  const present = new Set([
    ...port.exports.values,
    ...port.exports.types,
    ...port.exports.components,
    ...inModule,
    ...starSources.keys(),
  ]);
  const items = source.statements.flatMap(statement => {
    const item = typeDeclItem(statement, port, present);
    return item ? [item] : [];
  });
  return {
    names: items.flatMap(item => (item.kind === ITEM_NAME ? [item.name] : [])),
    live: new Set(
      items.flatMap(item => (item.kind === ITEM_LIVE ? [item.name] : [])),
    ),
    valueExports: items.flatMap(item =>
      item.kind === ITEM_VALUE ? [item.line] : [],
    ),
    starClasses: [...starSources.entries()].filter(([name]) =>
      source.statements.some(
        stmt => ts.isClassDeclaration(stmt) && stmt.name?.text === name,
      ),
    ),
  };
}

export function publicDeclarations(
  file: string,
  port: IPortedFile,
): IPortedFile[] {
  if (!file.endsWith('.js') || port.moduleCode === null) return [];
  const declaration = file.replace(/\.js$/, '.d.ts');
  if (!existsSync(declaration)) return [];
  const code = readFileSync(declaration, 'utf8');
  const source = ts.createSourceFile(
    declaration,
    code,
    ts.ScriptTarget.Latest,
    true,
  );
  const { names, live, valueExports, starClasses } = declarationNames(
    source,
    port,
    file,
  );
  if (valueExports.length > 0)
    port.moduleCode += `\n${valueExports.join('\n')}\n`;
  const path = port.outPath.replace(/\.[jt]sx?$/, '.public-types.d.ts');
  const specifier = `./${basename(path, '.d.ts')}`;
  const hasDefault =
    source.statements.some(ts.isExportAssignment) &&
    typeDefaultObject(port, specifier, DEFAULT_EXPORT);
  const hasTypes =
    names.length > 0 || source.statements.some(ts.isClassDeclaration);
  if (!hasDefault && !hasTypes && !variableNames(source).size) return [];
  if (live.size) {
    for (const name of reexportedVariables(file, port.moduleCode, live)) {
      port.moduleCode += `\nexport type ${name} = import('${specifier}').${name};\n`;
    }
  }
  for (const [name, from] of starClasses) {
    const local = `_${name}`;
    port.moduleCode += `\nimport { ${name} as ${local} } from '${from}';\nexport const ${name}: typeof import('${specifier}').${name} = ${local};\nexport type ${name} = import('${specifier}').${name};\n`;
  }
  if (names.length > 0) {
    port.moduleCode += `\nexport type { ${names.join(', ')} } from '${specifier}';\n`;
  }
  return [plainFile(path, code)];
}

// Resolve names after scanning the file because `export` can precede `import`
function namedObjects(entry: ts.SourceFile, names: Set<string>) {
  const imports = new Map<string, string>();
  const exports: ts.ExportSpecifier[] = [];
  entry.statements.forEach(statement => {
    if (ts.isImportDeclaration(statement)) {
      const local = statement.importClause?.name;
      const path = statement.moduleSpecifier;
      if (!local || !ts.isStringLiteral(path) || !path.text.startsWith('.'))
        return;
      imports.set(local.text, join(dirname(entry.fileName), `${path.text}.ts`));
      return;
    }
    if (!ts.isExportDeclaration(statement) || statement.moduleSpecifier) return;
    exports.push(...namedValueExports(statement, names));
  });
  const objects = new Map<string, string>();
  for (const item of exports) {
    const name = item.name.text;
    const path = imports.get(item.propertyName?.text ?? name);
    if (path) objects.set(path, name);
  }
  return objects;
}

export function typeNamedObjects(files: IPortedFile[]) {
  const byPath = new Map(files.map(file => [file.outPath, file]));
  for (const { outPath, moduleCode } of files) {
    if (!moduleCode || !outPath.endsWith('.public-types.d.ts')) continue;
    const path = outPath.replace(/\.public-types\.d\.ts$/, '.ts');
    const entry = byPath.get(path);
    if (!entry?.moduleCode) continue;
    const names = variableNames(parse(outPath, moduleCode));
    const objects = namedObjects(parse(path, entry.moduleCode), names);
    for (const [file, name] of objects) {
      const port = byPath.get(file);
      if (!port) continue;
      const specifier = relativeSpecifier(
        file,
        outPath.slice(0, -DECLARATION_FILE.length),
      );
      typeDefaultObject(port, specifier, name);
    }
  }
}
