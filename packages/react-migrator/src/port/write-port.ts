// Puts a port on disk: its files, the helpers they import and the ledger of what was ported
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import ts from 'typescript';
import { URL, fileURLToPath } from 'node:url';
import { DEFAULT_EXPORT, filesUnder, resolveModule } from '../source-graph.ts';
import { runtimeFileOf } from './runtime-files.ts';
import { alignHookInterfaceReturns } from './hook-interface-types.ts';
import { parse, reconcilePublicClassFields } from './public-class-fields.ts';
import { relativeSpecifier } from './vue-sfc/sfc-imports.ts';
import type { IPortTarget } from './targets.ts';
import type { IPortRuntime } from './vue-sfc/hooks.ts';
import type { IPortedFile } from './vue-sfc/port-file.ts';
import type { IPackageState } from './vue-sfc/sfc-imports.ts';

const LEDGER_FILE = 'ledger.json';
const DECLARATION_FILE = '.d.ts';
const AMBIENT_DECLARATION = /^\s*declare\s+(?:module\s+['"]|global\s*\{)/m;
const RUNTIME_EXTENSIONS = ['.ts', '.tsx', '.svelte'] as const;
const SHARED_RUNTIME_DIR = './shared-runtime/';

// Where a target's copied helpers come from
export type IRuntimeSetup = {
  runtimeDir: string;
  // The files a copied helper imports, copied beside it
  companions?: Partial<Record<IPortRuntime, readonly string[]>>;
};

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

// A live class export already declares the instance type
function declarationNames(source: ts.SourceFile, port: IPortedFile) {
  const entry = port.moduleCode ? parse(port.outPath, port.moduleCode) : null;
  const inModule = (entry?.statements ?? []).flatMap(statement => [
    ...exportedValueNames(statement),
    ...exportedTypeNames(statement),
  ]);
  const present = new Set([
    ...port.exports.values,
    ...port.exports.types,
    ...port.exports.components,
    ...inModule,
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
  const { names, live, valueExports } = declarationNames(source, port);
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
  if (names.length > 0) {
    port.moduleCode += `\nexport type { ${names.join(', ')} } from '${specifier}';\n`;
  }
  return [plainFile(path, code)];
}

// A line that reaches another file, which a verbatim copy would leave pointing at upstream's
const REACHES_OUT =
  /^\s*import\b|^\s*export\s*(?:\*|\{[^}]*\})[^;'"]*\bfrom\b|\brequire\(/m;

// Self-contained JavaScript with its types, a generated parser mostly: both are carried
export function typedScript(
  file: string,
  outPath: string,
): [string, string][] | null {
  const declaration = file.replace(/\.js$/, DECLARATION_FILE);
  if (declaration === file || !existsSync(declaration)) return null;
  const code = readFileSync(file, 'utf8');
  const types = readFileSync(declaration, 'utf8');
  if (REACHES_OUT.test(code) || REACHES_OUT.test(types)) return null;
  const stem = outPath.replace(/\.[jt]sx?$/, '');
  return [
    [`${stem}.js`, code],
    [`${stem}${DECLARATION_FILE}`, types],
  ];
}

// A previous port is replaced whole; a folder that holds anything else is left alone
export function clearOutDir(outDir: string): void {
  if (!existsSync(outDir)) return;
  const isPreviousPort = existsSync(join(outDir, LEDGER_FILE));
  if (!isPreviousPort && readdirSync(outDir).length > 0) {
    throw new Error(
      `${outDir} is not empty and holds no ${LEDGER_FILE}: refusing to overwrite it`,
    );
  }
  rmSync(outDir, { recursive: true, force: true });
}

export function writeOut(outDir: string, path: string, code: string): void {
  const target = join(outDir, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, code);
}

// A copied helper keeps its own extension: Solid's needs JSX where Vue's is plain TypeScript.
// One that targets spell alike sits in the shared folder
function runtimeSource(
  runtimeDir: string,
  name: string,
): { path: string; file: string } {
  for (const dir of [runtimeDir, SHARED_RUNTIME_DIR]) {
    const sourceDir = fileURLToPath(new URL(dir, import.meta.url));
    const extension = RUNTIME_EXTENSIONS.find(each =>
      existsSync(join(sourceDir, `${name}${each}`)),
    );
    if (extension === undefined) continue;
    return {
      path: join(sourceDir, `${name}${extension}`),
      file: `${name}${extension}`,
    };
  }
  throw new Error(`no copied helper ${name} in ${runtimeDir}`);
}

function helperFiles(
  ported: IPortedFile[],
  setup: IRuntimeSetup,
  target: IPortTarget,
): Set<string> {
  const names = ported.flatMap(file => [...file.runtime]);
  return new Set(
    names.flatMap(name => [
      runtimeFileOf(name, target),
      ...(setup.companions?.[name] ?? []),
    ]),
  );
}

// No file imports ambient declaration files, so the walk from the entry never meets one
function copyAmbient(root: string, outDir: string): string[] {
  const declaring = filesUnder(root).filter(
    file =>
      file.endsWith(DECLARATION_FILE) &&
      AMBIENT_DECLARATION.test(readFileSync(file, 'utf8')),
  );
  return declaring.map(file => {
    const path = relative(root, file);
    writeOut(outDir, path, readFileSync(file, 'utf8'));
    return path;
  });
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

function typeNamedObjects(files: IPortedFile[]) {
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

export function writePort(
  outDir: string,
  ported: IPortedFile[],
  state: IPackageState,
  setup: IRuntimeSetup,
): string[] {
  alignHookInterfaceReturns(ported, state.target);
  typeNamedObjects(ported);
  reconcilePublicClassFields(ported, state.root);
  const written: string[] = copyAmbient(state.root, outDir);
  for (const file of ported) {
    if (file.moduleCode !== null) {
      writeOut(outDir, file.outPath, file.moduleCode);
      written.push(file.outPath);
    }
    for (const sfc of file.sfcs) {
      writeOut(outDir, sfc.outPath, sfc.code);
      written.push(sfc.outPath);
    }
  }
  for (const helper of helperFiles(ported, setup, state.target)) {
    const { path, file } = runtimeSource(setup.runtimeDir, helper);
    writeOut(outDir, file, readFileSync(path, 'utf8'));
    written.push(file);
  }
  const entries = ported.flatMap(file =>
    file.entries.map(entry => ({
      ...entry,
      file: relative(state.root, entry.file),
    })),
  );
  writeOut(
    outDir,
    LEDGER_FILE,
    `${JSON.stringify({ files: written, entries }, null, 2)}\n`,
  );
  return written;
}
