// Every runtime export of upstream is called by a scenario, read from a coverage report
import ts from 'typescript';
import { moduleExports } from './surface.ts';

type IFunctionEntry = { decl: { start: { line: number; column: number } } };
type IFileCoverage = {
  fnMap: Record<string, IFunctionEntry>;
  f: Record<string, number>;
};
export type ICoverage = Record<string, IFileCoverage>;

type ICalledExports = {
  called: string[];
  uncalled: string[];
  uncountable: string[];
};

// The outer function starts first: a callback inside it says nothing about the export
function runsOf(node: ts.Node, coverage: ICoverage): number {
  const source = node.getSourceFile();
  const file = coverage[source.fileName];
  if (file === undefined) throw new Error(`no coverage of ${source.fileName}`);
  const inside = Object.entries(file.fnMap)
    .map(([key, { decl }]) => {
      const { line, column } = decl.start;
      return {
        key,
        at: source.getPositionOfLineAndCharacter(line - 1, column),
      };
    })
    .filter(({ at }) => at >= node.getStart() && at < node.getEnd())
    .sort((left, right) => left.at - right.at);
  return inside.length === 0 ? 0 : file.f[inside[0].key];
}

type ICountable = { name: string; node: ts.Node };

function publicMethods(name: string, of: ts.ClassDeclaration): ICountable[] {
  const hidden = ts.ModifierFlags.Private | ts.ModifierFlags.Protected;
  return of.members.filter(ts.isMethodDeclaration).flatMap(method => {
    const isHidden =
      ts.isPrivateIdentifier(method.name) ||
      (ts.getCombinedModifierFlags(method) & hidden) !== 0;
    if (isHidden || method.body === undefined) return [];
    return [{ name: `${name}.${method.name.getText()}`, node: method }];
  });
}

// What a caller can run of one export: itself, or each public method of a class
function countableOf(name: string, declaration: ts.Declaration): ICountable[] {
  if (ts.isClassDeclaration(declaration))
    return publicMethods(name, declaration);
  // A `const` is a function only when what it is given is one
  const node = ts.isVariableDeclaration(declaration)
    ? declaration.initializer
    : declaration;
  return ts.isFunctionLike(node) ? [{ name, node }] : [];
}

export function calledExports(
  upstreamEntry: string,
  coverage: ICoverage,
): ICalledExports {
  const { checker, symbols } = moduleExports(upstreamEntry);
  const report: ICalledExports = { called: [], uncalled: [], uncountable: [] };
  for (const symbol of symbols) {
    const isAlias = (symbol.flags & ts.SymbolFlags.Alias) !== 0;
    const target = isAlias ? checker.getAliasedSymbol(symbol) : symbol;
    // A type has no value declaration, and neither has a name of a module that is not installed
    const declaration = target.valueDeclaration;
    if (declaration === undefined) continue;
    const countable = countableOf(symbol.getName(), declaration);
    if (countable.length === 0) report.uncountable.push(symbol.getName());
    for (const { name, node } of countable)
      report[runsOf(node, coverage) > 0 ? 'called' : 'uncalled'].push(name);
  }
  report.called.sort();
  report.uncalled.sort();
  report.uncountable.sort();
  return report;
}
