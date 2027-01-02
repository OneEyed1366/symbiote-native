// Finishes merged `.d.ts` types: local typeof inlining, extra props widening, comments, casts
import type {
  File,
  MemberExpression,
  Node,
  Program,
  Statement,
  TSPropertySignature,
  TSType,
  TSTypeAliasDeclaration,
  TSTypeQuery,
} from '@babel/types';
import type { NodePath } from '@babel/traverse';
import { babelTypes as t, traverse } from '../source-graph.ts';
import { namesIn } from './vue-sfc/memo-deps.ts';
import { varTypeAnnotationOf } from './dts-sibling-members.ts';

const TYPE_PROPS = 'props';

function innerNode(statement: Statement): Node {
  return t.isExportNamedDeclaration(statement) && statement.declaration
    ? statement.declaration
    : statement;
}

function isThisPropMember(node: Node): node is MemberExpression {
  if (!t.isMemberExpression(node) || node.computed) return false;
  const owner = node.object;
  if (!t.isMemberExpression(owner) || owner.computed) return false;
  if (!t.isThisExpression(owner.object)) return false;
  return t.isIdentifier(owner.property, { name: TYPE_PROPS });
}

function namedPropReads(cls: Node): Set<string> {
  const reads: string[] = [];
  t.traverseFast(cls, node => {
    if (!isThisPropMember(node) || !t.isIdentifier(node.property)) return;
    reads.push(node.property.name);
  });
  return new Set(reads);
}

function optionalAnyProp(name: string): TSPropertySignature {
  const prop = t.tsPropertySignature(
    t.identifier(name),
    t.tsTypeAnnotation(t.tsAnyKeyword()),
  );
  prop.optional = true;
  return prop;
}

function widenAlias(
  alias: TSTypeAliasDeclaration,
  reads: ReadonlySet<string>,
): void {
  const used = namesIn(alias.typeAnnotation);
  const extraNames = [...reads].filter(name => !used.has(name));
  if (extraNames.length === 0) return;
  const extra = t.tsTypeLiteral(extraNames.map(optionalAnyProp));
  alias.typeAnnotation = t.tsIntersectionType([alias.typeAnnotation, extra]);
}

// A class read like `this.props.onSwipe` can name a deprecated prop its `.d.ts` omits
function widenPropsForReads(
  program: Program,
  typeStatements: readonly Statement[],
): void {
  const aliases = new Map<string, TSTypeAliasDeclaration>();
  for (const statement of typeStatements) {
    const inner = innerNode(statement);
    if (t.isTSTypeAliasDeclaration(inner)) aliases.set(inner.id.name, inner);
  }
  for (const statement of program.body) {
    const cls = innerNode(statement);
    if (!t.isClassDeclaration(cls)) continue;
    const params = cls.superTypeParameters?.params[0];
    if (
      !params ||
      !t.isTSTypeReference(params) ||
      !t.isIdentifier(params.typeName)
    )
      continue;
    const alias = aliases.get(params.typeName.name);
    if (alias) widenAlias(alias, namedPropReads(cls));
  }
}

function inlineVarTypeQueries(
  ast: File,
  varTypes: ReadonlyMap<string, TSType>,
  dtsValues: ReadonlyMap<string, Node>,
): void {
  traverse(ast, {
    TSTypeQuery(path: NodePath<TSTypeQuery>) {
      const expr = path.node.exprName;
      if (!t.isIdentifier(expr)) return;
      const local = varTypes.get(expr.name);
      if (local) {
        path.replaceWith(t.cloneNode(local, true));
        return;
      }
      if (path.scope.getBinding(expr.name)) return;
      const fromDts = varTypeAnnotationOf(dtsValues.get(expr.name));
      if (fromDts && !t.isTSTypeQuery(fromDts))
        path.replaceWith(t.cloneNode(fromDts, true));
    },
  });
}

function relaxExpectErrorComments(ast: File): void {
  const relax = (comment: { value: string } | undefined) => {
    if (comment?.value.includes('@ts-expect-error'))
      comment.value = comment.value.replace('@ts-expect-error', '@ts-ignore');
  };
  for (const comment of ast.comments ?? []) relax(comment);
  t.traverseFast(ast.program, node => {
    for (const comment of [
      ...(node.leadingComments ?? []),
      ...(node.innerComments ?? []),
      ...(node.trailingComments ?? []),
    ])
      relax(comment);
  });
}

function castNestedArgs(fn: Node): void {
  t.traverseFast(fn, node => {
    if (!t.isCallExpression(node)) return;
    node.arguments = node.arguments.map(arg =>
      t.isCallExpression(arg) ? t.tsAsExpression(arg, t.tsAnyKeyword()) : arg,
    );
  });
}

function castPrivateFn(
  id: Node | null | undefined,
  fn: Node | undefined,
  declaredNames: ReadonlySet<string>,
): void {
  if (!t.isIdentifier(id) || !t.isFunction(fn)) return;
  if (!declaredNames.has(id.name)) castNestedArgs(fn);
}

// Private JS helpers call external typed APIs whose declared returns disagree with params
function castPrivateCallArgs(
  program: Program,
  declaredNames: ReadonlySet<string>,
): void {
  for (const statement of program.body) {
    const inner = innerNode(statement);
    if (t.isFunctionDeclaration(inner)) {
      castPrivateFn(inner.id, inner, declaredNames);
    } else if (t.isVariableDeclaration(inner)) {
      for (const decl of inner.declarations) {
        castPrivateFn(decl.id, decl.init ?? undefined, declaredNames);
      }
    }
  }
}

function collectVarTypes(
  program: Program,
  values: ReadonlyMap<string, Node>,
): Map<string, TSType> {
  const declarations = program.body.flatMap(statement => {
    const inner = innerNode(statement);
    return t.isVariableDeclaration(inner) ? inner.declarations : [];
  });
  const found = new Map<string, TSType>();
  for (const decl of declarations) {
    if (!t.isIdentifier(decl.id) || t.isFunction(decl.init)) continue;
    const type = varTypeAnnotationOf(values.get(decl.id.name));
    if (type) found.set(decl.id.name, type);
  }
  return found;
}

// A root index.d.ts type can reference its own consts, which live in another source file
export function inlineDtsConstTypes(
  ast: File,
  dtsValues: ReadonlyMap<string, Node>,
): void {
  inlineVarTypeQueries(ast, new Map(), dtsValues);
}

// Applies the finishing passes after `.d.ts` types land in the `.js` AST
export function finishSiblingTypes(
  ast: File,
  typeStatements: readonly Statement[],
  values: ReadonlyMap<string, Node>,
): void {
  const program = ast.program;
  inlineVarTypeQueries(ast, collectVarTypes(program, values), values);
  widenPropsForReads(program, typeStatements);
  relaxExpectErrorComments(ast);
  castPrivateCallArgs(program, new Set(values.keys()));
}
