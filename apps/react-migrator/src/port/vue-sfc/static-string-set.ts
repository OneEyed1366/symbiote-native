import type { Expression, Statement } from '@babel/types';
import {
  babelTypes as t,
  findImportTarget,
  resolveModule,
} from '../../source-graph.ts';
import type { IReadFile } from '../../source-graph.ts';
import { findReExport } from '../angular/prop-names-typeof.ts';

type IResolveContext = {
  file: string;
  readFile: IReadFile;
  seen: ReadonlySet<string>;
};

function initializer(body: Statement[], name: string): Expression | null {
  for (const statement of body) {
    const declaration = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    if (!t.isVariableDeclaration(declaration, { kind: 'const' })) continue;
    for (const entry of declaration.declarations) {
      if (t.isIdentifier(entry.id, { name }) && t.isExpression(entry.init))
        return entry.init;
    }
  }
  return null;
}

function resolveName(name: string, ctx: IResolveContext): Set<string> | null {
  const id = `${ctx.file}:${name}`;
  if (ctx.seen.has(id)) return null;
  const next = { ...ctx, seen: new Set(ctx.seen).add(id) };
  const body = ctx.readFile(ctx.file).program.body;
  const value = initializer(body, name);
  if (value) return resolveExpression(value, next);
  const imported = findImportTarget(body, name);
  const reExport = findReExport(body, name);
  const candidates = [
    ...(imported
      ? [{ module: imported.module, local: imported.imported }]
      : []),
    ...(reExport?.module
      ? [{ module: reExport.module, local: reExport.localName }]
      : []),
    ...body.flatMap(s =>
      t.isExportAllDeclaration(s)
        ? [{ module: s.source.value, local: name }]
        : [],
    ),
  ].flatMap(candidate => {
    const target = resolveModule(ctx.file, candidate.module);
    return target ? [{ file: target, local: candidate.local }] : [];
  });
  for (const candidate of candidates) {
    const found = resolveName(candidate.local, {
      ...next,
      file: candidate.file,
    });
    if (found) return found;
  }
  return null;
}

function resolveExpression(
  value: Expression,
  ctx: IResolveContext,
): Set<string> | null {
  if (
    t.isTSAsExpression(value) ||
    t.isTSSatisfiesExpression(value) ||
    t.isTSTypeAssertion(value)
  ) {
    return resolveExpression(value.expression, ctx);
  }
  if (t.isIdentifier(value)) return resolveName(value.name, ctx);
  if (
    t.isNewExpression(value) &&
    t.isIdentifier(value.callee, { name: 'Set' })
  ) {
    if (value.arguments.length !== 1 || !t.isExpression(value.arguments[0]))
      return null;
    return resolveExpression(value.arguments[0], ctx);
  }
  if (!t.isArrayExpression(value)) return null;
  return resolveArray(value.elements, ctx);
}

function resolveArray(
  items: import('@babel/types').ArrayExpression['elements'],
  ctx: IResolveContext,
): Set<string> | null {
  const names = new Set<string>();
  for (const item of items) {
    if (t.isStringLiteral(item)) names.add(item.value);
    else if (t.isSpreadElement(item) && t.isExpression(item.argument)) {
      const spread = resolveExpression(item.argument, ctx);
      if (!spread) return null;
      for (const name of spread) names.add(name);
    } else return null;
  }
  return names;
}

export function staticStringSet(
  name: string,
  file: string,
  readFile: IReadFile,
): ReadonlySet<string> | null {
  return resolveName(name, { file, readFile, seen: new Set() });
}
