import type { NodePath } from '@babel/traverse';
import type {
  Function as IFunction,
  Node,
  Program,
  Statement,
  TSInterfaceDeclaration,
  TSType,
  TSTypeAliasDeclaration,
  TSTypeElement,
  TSTypeReference,
} from '@babel/types';
import { existsSync } from 'node:fs';
import {
  DEFAULT_EXPORT,
  babelTypes as t,
  importedNameOf,
  parseFile,
  resolveModule,
} from '../../source-graph.ts';
import type { IReadFile } from '../../source-graph.ts';
import { propsTypeOf } from './component-props.ts';

type ITypeContext = {
  program: Program;
  file: string | null;
  readFile: IReadFile;
};

type ITypeDecl = TSTypeAliasDeclaration | TSInterfaceDeclaration;
type IImportLink = { source: string; imported: string };

const DEFINE_PROPS = 'defineProps';
const MAX_DEPTH = 6;
const PARTIAL_HELPER = 'Partial';
const READONLY_HELPER = 'Readonly';

const EXTRA_NODE_NAMES: ReadonlySet<string> = new Set<string>(
  Object.values({
    VNode: 'VNode',
    VNodeChild: 'VNodeChild',
    Snippet: 'Snippet',
    ReactNode: 'ReactNode',
    ReactElement: 'ReactElement',
    Node: 'Node',
  } as const),
);

const asTypeDecl = (node: Node | null | undefined): ITypeDecl | null => {
  if (!node) return null;
  return t.isTSTypeAliasDeclaration(node) || t.isTSInterfaceDeclaration(node)
    ? node
    : null;
};

const tsMemberLabel = (member: TSTypeElement): string | null => {
  if (!t.isTSPropertySignature(member)) return null;
  return t.isIdentifier(member.key) ? member.key.name : null;
};

const tsMemberType = (member: TSTypeElement): TSType | null => {
  if (!t.isTSPropertySignature(member)) return null;
  return member.typeAnnotation ? member.typeAnnotation.typeAnnotation : null;
};

function unwrapStatementDecl(statement: Statement): Node {
  return t.isExportNamedDeclaration(statement) && statement.declaration
    ? statement.declaration
    : statement;
}

const typeDeclNamed = (
  statement: Statement,
  name: string,
): ITypeDecl | null => {
  const decl = asTypeDecl(unwrapStatementDecl(statement));
  return decl && decl.id.name === name ? decl : null;
};

function findLocalTypeDecl(program: Program, name: string): ITypeDecl | null {
  return (
    program.body
      .map(statement => typeDeclNamed(statement, name))
      .find(Boolean) ?? null
  );
}

function findImportForLocal(
  program: Program,
  localName: string,
): IImportLink | null {
  // Resolves local alias -> imported symbol; findImportLocal does the inverse lookup
  const links = program.body.flatMap(statement => {
    if (!t.isImportDeclaration(statement)) return [];
    return statement.specifiers.flatMap(spec => {
      if (spec.local.name !== localName || t.isImportNamespaceSpecifier(spec))
        return [];
      return [
        { source: statement.source.value, imported: importedNameOf(spec) },
      ];
    });
  });
  return links[0] ?? null;
}

function findDefaultExportType(
  program: Program,
  name: string,
): ITypeDecl | null {
  if (name !== DEFAULT_EXPORT) return null;
  const decls = program.body.flatMap(statement =>
    t.isExportDefaultDeclaration(statement)
      ? [asTypeDecl(statement.declaration)]
      : [],
  );
  return decls.find(Boolean) ?? null;
}

function specExportedTarget(statement: Statement, name: string): string | null {
  if (!t.isExportNamedDeclaration(statement) || statement.source) return null;
  const locals = statement.specifiers.flatMap(spec => {
    if (!t.isExportSpecifier(spec) || !t.isIdentifier(spec.local)) return [];
    return t.isIdentifier(spec.exported) && spec.exported.name === name
      ? [spec.local.name]
      : [];
  });
  return locals[0] ?? null;
}

function findNamedExportType(program: Program, name: string): ITypeDecl | null {
  const candidates = program.body.map(statement =>
    t.isExportNamedDeclaration(statement) && statement.source
      ? typeDeclNamed(statement, name)
      : (typeDeclNamed(statement, name) ??
        findLocalTypeDecl(program, specExportedTarget(statement, name) ?? '')),
  );
  return candidates.find(Boolean) ?? null;
}

function findExportedTypeDecl(
  program: Program,
  name: string,
): ITypeDecl | null {
  return (
    findDefaultExportType(program, name) ?? findNamedExportType(program, name)
  );
}

function loadImportedContext(
  ref: IImportLink,
  ctx: ITypeContext,
): { program: Program; name: string; ctx: ITypeContext } | null {
  if (!ctx.file || !ref.source.startsWith('.')) return null;
  const target = resolveModule(ctx.file, ref.source);
  if (!target || !existsSync(target)) return null;
  try {
    const ast = ctx.readFile(target);
    return {
      program: ast.program,
      name: ref.imported,
      ctx: { program: ast.program, file: target, readFile: ctx.readFile },
    };
  } catch {
    return null;
  }
}

function membersOfDecl(
  decl: ITypeDecl,
  ctx: ITypeContext,
  depth: number,
): TSTypeElement[] {
  return t.isTSInterfaceDeclaration(decl)
    ? decl.body.body
    : typeMembersIn(decl.typeAnnotation, ctx, depth + 1);
}

function membersOfRef(
  type: TSTypeReference,
  ctx: ITypeContext,
  depth: number,
): TSTypeElement[] {
  // Unwraps Partial/Readonly and imported/local type decls; withRefMember adds a ref prop instead
  if (!t.isIdentifier(type.typeName)) return [];
  const { name } = type.typeName;
  const inner =
    name === READONLY_HELPER || name === PARTIAL_HELPER
      ? type.typeParameters?.params[0]
      : undefined;
  if (inner) return typeMembersIn(inner, ctx, depth + 1);
  const local = findLocalTypeDecl(ctx.program, name);
  if (local) return membersOfDecl(local, ctx, depth + 1);
  const found = findImportForLocal(ctx.program, name);
  const loaded = found ? loadImportedContext(found, ctx) : null;
  const decl = loaded
    ? findExportedTypeDecl(loaded.program, loaded.name)
    : null;
  return loaded && decl ? membersOfDecl(decl, loaded.ctx, depth + 1) : [];
}

function typeMembersIn(
  type: Node,
  ctx: ITypeContext,
  depth: number,
): TSTypeElement[] {
  if (depth > MAX_DEPTH) return [];
  if (t.isTSTypeLiteral(type)) return type.members;
  if (t.isTSIntersectionType(type))
    return type.types.flatMap(part => typeMembersIn(part, ctx, depth + 1));
  return t.isTSTypeReference(type) ? membersOfRef(type, ctx, depth) : [];
}

function aliasAnnotationOf(
  type: TSTypeReference,
  ctx: ITypeContext,
): { type: TSType; ctx: ITypeContext } | null {
  if (!t.isIdentifier(type.typeName)) return null;
  const local = findLocalTypeDecl(ctx.program, type.typeName.name);
  if (local && t.isTSTypeAliasDeclaration(local))
    return { type: local.typeAnnotation, ctx };
  const found = findImportForLocal(ctx.program, type.typeName.name);
  const loaded = found ? loadImportedContext(found, ctx) : null;
  const decl = loaded
    ? findExportedTypeDecl(loaded.program, loaded.name)
    : null;
  return loaded && decl && t.isTSTypeAliasDeclaration(decl)
    ? { type: decl.typeAnnotation, ctx: loaded.ctx }
    : null;
}

function isIndexedNodeProp(
  type: TSType,
  nodeTypes: ReadonlySet<string>,
  ctx: ITypeContext,
  depth: number,
): boolean {
  if (!t.isTSIndexedAccessType(type)) return false;
  const { indexType } = type;
  if (!t.isTSLiteralType(indexType) || !t.isStringLiteral(indexType.literal))
    return false;
  const wanted = indexType.literal.value;
  const member = typeMembersIn(type.objectType, ctx, depth + 1).find(
    item => tsMemberLabel(item) === wanted,
  );
  return member
    ? isNodeType(tsMemberType(member), nodeTypes, ctx, depth + 1)
    : false;
}

function tsRefLabel(typeName: TSTypeReference['typeName']): string | null {
  if (t.isIdentifier(typeName)) return typeName.name;
  return t.isTSQualifiedName(typeName) && t.isIdentifier(typeName.right)
    ? typeName.right.name
    : null;
}

function isNamedRefNodeType(
  type: TSTypeReference,
  nodeTypes: ReadonlySet<string>,
  ctx: ITypeContext,
  depth: number,
): boolean {
  const label = tsRefLabel(type.typeName);
  if (label !== null && (nodeTypes.has(label) || EXTRA_NODE_NAMES.has(label)))
    return true;
  const alias = aliasAnnotationOf(type, ctx);
  return (
    alias !== null && isNodeType(alias.type, nodeTypes, alias.ctx, depth + 1)
  );
}

function isNodeType(
  type: TSType | null,
  nodeTypes: ReadonlySet<string>,
  ctx: ITypeContext,
  depth: number,
): boolean {
  if (!type || depth > MAX_DEPTH) return false;
  if (t.isTSUnionType(type) || t.isTSIntersectionType(type)) {
    return type.types.some(part => isNodeType(part, nodeTypes, ctx, depth + 1));
  }
  if (isIndexedNodeProp(type, nodeTypes, ctx, depth)) return true;
  return (
    t.isTSTypeReference(type) && isNamedRefNodeType(type, nodeTypes, ctx, depth)
  );
}

function definePropsType(program: Program): TSType | null {
  let found: TSType | null = null;
  t.traverseFast(program, node => {
    if (found || !t.isCallExpression(node)) return;
    if (!t.isIdentifier(node.callee, { name: DEFINE_PROPS })) return;
    const param = node.typeParameters?.params[0];
    if (param && t.isTSType(param)) found = param;
  });
  return found;
}

function nodeNamesInProps(
  type: TSType,
  nodeTypes: ReadonlySet<string>,
  ctx: ITypeContext,
): string[] {
  return typeMembersIn(type, ctx, 0).flatMap(member => {
    const key = tsMemberLabel(member);
    return key !== null && isNodeType(tsMemberType(member), nodeTypes, ctx, 0)
      ? [key]
      : [];
  });
}

// Element-typed props get drawn through the node outlet rather than interpolated as text
export function nodePropsOf(
  input: {
    fn: NodePath<IFunction>;
    program: NodePath<Program>;
    source?: { file: string; readFile: IReadFile };
  },
  nodeTypes: readonly string[],
): Set<string> {
  const declared = propsTypeOf(input.fn);
  const types = [
    declared?.typeAnnotation,
    definePropsType(input.program.node),
  ].filter((type): type is TSType => Boolean(type && t.isTSType(type)));
  const ctx: ITypeContext = {
    program: input.program.node,
    file: input.source?.file ?? null,
    readFile: input.source?.readFile ?? parseFile,
  };
  const nodeTypeSet = new Set(nodeTypes);
  return new Set(
    types.flatMap(type => nodeNamesInProps(type, nodeTypeSet, ctx)),
  );
}
