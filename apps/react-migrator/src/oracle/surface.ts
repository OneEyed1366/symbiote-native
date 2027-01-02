// Every export of upstream, a type as much as a value, is in the generated copy
import { existsSync } from 'node:fs';
import ts from 'typescript';
import { isHookName } from '../port/react-shapes.ts';
import { PORT_TARGET } from '../port/targets.ts';
import type { IPortTarget } from '../port/targets.ts';

const NAME_LISTING: ts.CompilerOptions = {
  allowJs: true,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  noEmit: true,
  types: [],
};

function ambientModuleSymbols(
  source: ts.SourceFile,
  checker: ts.TypeChecker,
): ts.Symbol[] | undefined {
  const declarations = source.statements.filter(
    (statement): statement is ts.ModuleDeclaration =>
      ts.isModuleDeclaration(statement) &&
      ts.isStringLiteral(statement.name) &&
      statement.body !== undefined &&
      ts.isModuleBlock(statement.body),
  );
  if (declarations.length === 0) return undefined;
  return declarations.flatMap(declaration => {
    const symbol = checker.getSymbolAtLocation(declaration.name);
    return symbol === undefined ? [] : checker.getExportsOfModule(symbol);
  });
}

// The symbols and not their names only: the call check follows each one to its declaration
export function moduleExports(entry: string): {
  checker: ts.TypeChecker;
  symbols: ts.Symbol[];
} {
  const program = ts.createProgram([entry], NAME_LISTING);
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(entry);
  if (source === undefined) throw new Error(`${entry} is no module`);
  const module = checker.getSymbolAtLocation(source);
  if (module !== undefined)
    return { checker, symbols: checker.getExportsOfModule(module) };
  const ambient = ambientModuleSymbols(source, checker);
  if (ambient === undefined) throw new Error(`${entry} is no module`);
  return { checker, symbols: ambient };
}

const exportedNames = (entry: string): string[] =>
  moduleExports(entry).symbols.map(each => each.getName());

function surfaceNames(entry: string): string[] {
  const names = exportedNames(entry);
  if (!/\.jsx?$/.test(entry)) return names;
  const declarations = entry.replace(/\.jsx?$/, '.d.ts');
  return existsSync(declarations)
    ? [...new Set([...names, ...exportedNames(declarations)])]
    : names;
}

// Each export of the entry -> the file that declares it, without its extension
export function declaringFiles(entry: string): Record<string, string> {
  const { checker, symbols } = moduleExports(entry);
  const homes = symbols.flatMap(symbol => {
    const isAlias = (symbol.flags & ts.SymbolFlags.Alias) !== 0;
    const origin = isAlias ? checker.getAliasedSymbol(symbol) : symbol;
    const file = origin.declarations?.[0]?.getSourceFile().fileName;
    if (file === undefined) return [];
    return [[symbol.getName(), file.replace(/\.[jt]sx?$/, '')]];
  });
  return Object.fromEntries(homes);
}

// A name exported by a file beside the entry but not by the entry -> that file, no extension
export function strayExports(
  entry: string,
  files: string[],
): Record<string, string> {
  const program = ts.createProgram([entry, ...files], NAME_LISTING);
  const checker = program.getTypeChecker();
  const exportsOf = (file: string): string[] => {
    const source = program.getSourceFile(file);
    const module = source && checker.getSymbolAtLocation(source);
    return module
      ? checker.getExportsOfModule(module).map(each => each.getName())
      : [];
  };
  const inEntry = new Set(exportsOf(entry));
  const homes = new Map<string, string>();
  for (const file of files) {
    if (file === entry) continue;
    for (const name of exportsOf(file)) {
      if (!inEntry.has(name) && !homes.has(name))
        homes.set(name, file.replace(/\.[jt]sx?$/, ''));
    }
  }
  return Object.fromEntries(homes);
}

export function missingExports(
  upstreamEntry: string,
  copyEntry: string,
  target: IPortTarget,
): string[] {
  const inCopy = new Set(surfaceNames(copyEntry));
  const isAngular = target === PORT_TARGET.angular;
  return surfaceNames(upstreamEntry)
    .filter(name => {
      // The migrator's own rename: an angular hook is `injectX`, as its developers expect
      const isRenamed = isAngular && isHookName(name);
      return !inCopy.has(isRenamed ? name.replace(/^use/, 'inject') : name);
    })
    .sort();
}
