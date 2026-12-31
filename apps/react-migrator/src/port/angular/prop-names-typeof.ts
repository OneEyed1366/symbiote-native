// Resolve `ComponentProps<typeof X>` through local/imported components and typed wrapper factories
import type {
  ArrowFunctionExpression,
  BlockStatement,
  CallExpression,
  ExportSpecifier,
  Expression,
  FunctionDeclaration,
  FunctionExpression,
  Node,
  Statement,
  TSType,
  TSTypeParameterDeclaration,
  TSTypeReference,
} from '@babel/types';
import {
  DEFAULT_EXPORT,
  babelTypes as t,
  findImportTarget,
  importedNameOf,
  resolveModule,
  type IReadFile,
} from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { PROPS_OF } from '../react-type-names.ts';
import { matchesTypeName, type IPropMember } from './prop-names-mapped.ts';

type IBoundType<TSource> = { type: TSType; source: TSource };
export type ITypeSourceBase = {
  file: string;
  readFile: IReadFile;
  typeArgs?: ReadonlyMap<string, IBoundType<ITypeSourceBase>>;
};

type IComponentPropsOps<TSource extends ITypeSourceBase> = {
  membersOf: (type: TSType, source: TSource) => IPropMember[];
  bindTypeArgs: (
    params: TSTypeParameterDeclaration | null | undefined,
    args: readonly TSType[],
    callerSource: TSource,
    declSource: TSource,
  ) => ReadonlyMap<string, IBoundType<ITypeSourceBase>> | undefined;
  unlisted: (what: string) => never;
};

type IFunctionNode =
  FunctionDeclaration | FunctionExpression | ArrowFunctionExpression;

type IValueTarget =
  | { kind: 'fn'; node: IFunctionNode; file: string }
  | { kind: 'call'; node: CallExpression; file: string };

type IValueLookup = {
  file: string;
  readFile: IReadFile;
  visited: Set<string>;
  exportedOnly: boolean;
};

type IReExportMatch = {
  localName: string;
  module: string | null;
};

const specifierExportName = (specifier: ExportSpecifier): string =>
  t.isIdentifier(specifier.exported)
    ? specifier.exported.name
    : specifier.exported.value;

export function findReExport(
  body: Statement[],
  name: string,
): IReExportMatch | null {
  for (const statement of body) {
    if (!t.isExportNamedDeclaration(statement)) continue;
    const specifier = statement.specifiers.find(
      each => t.isExportSpecifier(each) && specifierExportName(each) === name,
    );
    if (!specifier || !t.isExportSpecifier(specifier)) continue;
    return {
      localName: specifier.local.name,
      module: statement.source ? statement.source.value : null,
    };
  }
  return null;
}

export { findImportTarget };

export const isFunctionNode = (
  node: Node | null | undefined,
): node is IFunctionNode =>
  t.isFunctionDeclaration(node) ||
  t.isFunctionExpression(node) ||
  t.isArrowFunctionExpression(node);

function valueTargetOf(
  node: Expression | FunctionDeclaration,
  file: string,
): IValueTarget | null {
  if (
    t.isTSAsExpression(node) ||
    t.isTSSatisfiesExpression(node) ||
    t.isParenthesizedExpression(node)
  ) {
    return valueTargetOf(node.expression, file);
  }
  if (isFunctionNode(node)) return { kind: 'fn', node, file };
  if (t.isCallExpression(node)) return { kind: 'call', node, file };
  return null;
}

function declarationValue(
  decl: Statement | null | undefined,
  name: string,
  file: string,
): IValueTarget | null {
  if (t.isFunctionDeclaration(decl) && decl.id?.name === name) {
    return { kind: 'fn', node: decl, file };
  }
  if (!t.isVariableDeclaration(decl)) return null;
  for (const declarator of decl.declarations) {
    if (!t.isIdentifier(declarator.id) || declarator.id.name !== name) continue;
    if (declarator.init) return valueTargetOf(declarator.init, file);
  }
  return null;
}

function localValueDeclaration(
  body: Statement[],
  name: string,
  exportedOnly: boolean,
  file: string,
): IValueTarget | null {
  for (const statement of body) {
    if (name === DEFAULT_EXPORT && t.isExportDefaultDeclaration(statement)) {
      const decl = statement.declaration;
      return t.isFunctionDeclaration(decl) || t.isExpression(decl)
        ? valueTargetOf(decl, file)
        : null;
    }
    if (exportedOnly && !t.isExportNamedDeclaration(statement)) continue;
    const decl = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    const found = declarationValue(decl, name, file);
    if (found !== null) return found;
  }
  return null;
}

function resolveExportAllValue(
  body: Statement[],
  name: string,
  ctx: IValueLookup,
): IValueTarget | null {
  for (const statement of body) {
    if (!t.isExportAllDeclaration(statement)) continue;
    const target = resolveModule(ctx.file, statement.source.value);
    if (target === null) continue;
    const found = resolveValue(name, {
      ...ctx,
      file: target,
      exportedOnly: true,
    });
    if (found !== null) return found;
  }
  return null;
}

export function resolveValue(name: string, ctx: IValueLookup): IValueTarget | null {
  const key = `${ctx.file}\0val\0${name}`;
  if (ctx.visited.has(key)) return null;
  ctx.visited.add(key);

  const body = ctx.readFile(ctx.file).program.body;
  const local = localValueDeclaration(body, name, ctx.exportedOnly, ctx.file);
  if (local !== null) return local;

  const reExport = findReExport(body, name);
  if (reExport !== null) {
    const target = reExport.module
      ? resolveModule(ctx.file, reExport.module)
      : ctx.file;
    if (target === null) return null;
    return resolveValue(reExport.localName, {
      ...ctx,
      file: target,
      exportedOnly: reExport.module !== null,
    });
  }

  if (ctx.exportedOnly) return resolveExportAllValue(body, name, ctx);

  const imported = findImportTarget(body, name);
  if (imported === null) return null;
  const target = resolveModule(ctx.file, imported.module);
  if (target === null) return null;
  return resolveValue(imported.imported, {
    ...ctx,
    file: target,
    exportedOnly: true,
  });
}

export function firstParamPropsType(fn: IFunctionNode): TSType | null {
  const [first] = fn.params;
  if (!first) return t.tsTypeLiteral([]);
  if (
    (t.isIdentifier(first) || t.isObjectPattern(first)) &&
    t.isTSTypeAnnotation(first.typeAnnotation)
  ) {
    return first.typeAnnotation.typeAnnotation;
  }
  return null;
}

function namedConstFunction(
  body: BlockStatement,
  name: string,
): IFunctionNode | null {
  for (const stmt of body.body) {
    if (!t.isVariableDeclaration(stmt)) continue;
    for (const decl of stmt.declarations) {
      if (!t.isIdentifier(decl.id) || decl.id.name !== name) continue;
      if (decl.init && isFunctionNode(decl.init)) return decl.init;
    }
  }
  return null;
}

function callTargetMembers<TSource extends ITypeSourceBase>(
  target: { node: CallExpression; file: string },
  source: TSource,
  ops: IComponentPropsOps<TSource>,
  visited: Set<string>,
): IPropMember[] | null {
  const { node: call, file: callFile } = target;
  if (!t.isIdentifier(call.callee)) return null;
  const factory = resolveValue(call.callee.name, {
    file: callFile,
    readFile: source.readFile,
    visited,
    exportedOnly: false,
  });
  if (factory?.kind !== 'fn') return null;
  const { body } = factory.node;
  let inner: IFunctionNode | null = isFunctionNode(body) ? body : null;
  if (t.isBlockStatement(body)) {
    const returns = body.body.filter(t.isReturnStatement);
    const arg = returns.length === 1 ? returns[0]?.argument : null;
    if (isFunctionNode(arg)) {
      inner = arg;
    } else if (t.isIdentifier(arg)) {
      inner = namedConstFunction(body, arg.name);
    }
  }
  const propsType = inner && firstParamPropsType(inner);
  if (!propsType) return null;
  const callSource: TSource = { ...source, file: callFile };
  const factorySource: TSource = {
    ...source,
    file: factory.file,
    typeArgs: undefined,
  };
  const typeParams = t.isTSTypeParameterDeclaration(factory.node.typeParameters)
    ? factory.node.typeParameters
    : undefined;
  const args = t.isTSTypeParameterInstantiation(call.typeParameters)
    ? call.typeParameters.params
    : [];
  const typeArgs = ops.bindTypeArgs(
    typeParams,
    args,
    callSource,
    factorySource,
  );
  return ops.membersOf(propsType, { ...factorySource, typeArgs });
}

export function componentPropsMembers<TSource extends ITypeSourceBase>(
  type: TSTypeReference,
  source: TSource,
  ops: IComponentPropsOps<TSource>,
): IPropMember[] | null {
  if (!matchesTypeName(type.typeName, PROPS_OF)) return null;
  const [arg] = type.typeParameters?.params ?? [];
  if (!arg || !t.isTSTypeQuery(arg) || !t.isIdentifier(arg.exprName)) {
    return ops.unlisted(`props type ${printCode(type)}`);
  }
  const visited = new Set<string>();
  const target = resolveValue(arg.exprName.name, {
    file: source.file,
    readFile: source.readFile,
    visited,
    exportedOnly: false,
  });
  if (!target) return ops.unlisted(`props type ${printCode(type)}`);
  if (target.kind === 'fn') {
    const propsType = firstParamPropsType(target.node);
    if (!propsType) return ops.unlisted(`props type ${printCode(type)}`);
    return ops.membersOf(propsType, {
      ...source,
      file: target.file,
      typeArgs: undefined,
    });
  }
  const members = callTargetMembers(target, source, ops, visited);
  return members ?? ops.unlisted(`props type ${printCode(type)}`);
}
