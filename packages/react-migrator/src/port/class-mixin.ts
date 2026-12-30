// Inline a mixin class factory call (`extends Mixin(React.PureComponent<P>, mod)`)
import { dirname, resolve } from 'node:path';
import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  ClassBody,
  ClassDeclaration,
  ClassExpression,
  ClassMethod,
  ClassProperty,
  Expression,
  File,
  Function as IFunction,
  ImportDeclaration,
  Node,
  Program,
  Statement,
  TSTypeParameterInstantiation,
} from '@babel/types';
import {
  DEFAULT_EXPORT,
  babelTypes as t,
  importedNameOf,
  resolveModule,
  traverse,
  type IReadFile,
} from '../source-graph.ts';
import { type IReactBindings, thisMemberName } from './react-shapes.ts';
import { namesIn } from './vue-sfc/memo-deps.ts';
import { relativeSpecifier } from './vue-sfc/sfc-imports.ts';

type IMixinSource = { file: string; readFile: IReadFile };
type IMixinMatch = { fn: IFunction; body: ClassExpression };
type IBaseArg = {
  baseExpr: Expression;
  baseTypeParams: TSTypeParameterInstantiation | null;
};
type IExtendsReact = (
  base: Expression | null | undefined,
  react: IReactBindings,
) => boolean;
type IResolvedMixin = {
  base: IBaseArg;
  targetFile: string;
  mixinAst: File;
  found: IMixinMatch;
  paramMap: Map<string, Expression>;
};

const CONSTRUCTOR_KIND: ClassMethod['kind'] = 'constructor';

function unwrapMixinClass(node: Node | null | undefined): IMixinMatch | null {
  if (!node || !t.isFunction(node)) return null;
  let body: Node | null = node.body;
  if (t.isBlockStatement(body)) {
    const last = body.body.at(-1);
    if (body.body.length !== 1 || !t.isReturnStatement(last)) return null;
    body = last.argument ?? null;
  }
  return t.isClassExpression(body) ? { fn: node, body } : null;
}

function exportedMixin(ast: File, exported: string): IMixinMatch | null {
  let name = exported;
  if (exported === DEFAULT_EXPORT) {
    const def = ast.program.body.find(stmt =>
      t.isExportDefaultDeclaration(stmt),
    );
    if (!def || !t.isExportDefaultDeclaration(def)) return null;
    if (!t.isIdentifier(def.declaration))
      return unwrapMixinClass(def.declaration);
    name = def.declaration.name;
  }
  for (const stmt of ast.program.body) {
    const decl = t.isExportNamedDeclaration(stmt) ? stmt.declaration : stmt;
    if (t.isVariableDeclaration(decl)) {
      const hit = decl.declarations.find(d => t.isIdentifier(d.id, { name }));
      if (hit) return unwrapMixinClass(hit.init);
    }
    if (t.isFunctionDeclaration(decl) && decl.id?.name === name) {
      return unwrapMixinClass(decl);
    }
  }
  return null;
}

function resolveMixinTarget(
  declaration: NodePath<ClassDeclaration>,
  call: CallExpression,
  source: IMixinSource,
): { targetFile: string; exported: string } | null {
  if (!t.isIdentifier(call.callee)) return null;
  const binding = declaration.scope.getBinding(call.callee.name);
  const specPath = binding?.path;
  if (!specPath?.isImportDefaultSpecifier() && !specPath?.isImportSpecifier()) {
    return null;
  }
  const parent = specPath.parent;
  if (!t.isImportDeclaration(parent)) return null;
  const { value: spec } = parent.source;
  if (!spec.startsWith('.')) return null;
  const targetFile = resolveModule(source.file, spec);
  if (!targetFile) return null;
  return { targetFile, exported: importedNameOf(specPath.node) };
}

function substituteParams(
  node: ClassMethod | ClassProperty | Expression,
  params: ReadonlyMap<string, Expression>,
): Node {
  if (params.size === 0) return node;
  const root = t.file(t.program([]));
  let readBack: () => Node;
  if (t.isClassMethod(node) || t.isClassProperty(node)) {
    const body = t.classBody([node]);
    root.program.body = [
      t.classDeclaration(t.identifier('__MixinHolder'), null, body),
    ];
    readBack = () => body.body[0];
  } else {
    const stmt = t.expressionStatement(node);
    root.program.body = [stmt];
    readBack = () => stmt.expression;
  }
  traverse(root, {
    Identifier(path) {
      if (!path.isReferencedIdentifier()) return;
      const replacement = params.get(path.node.name);
      if (!replacement) return;
      path.replaceWith(t.cloneNode(replacement, true));
      path.skip();
    },
  });
  return readBack();
}

function ctorFieldInits(
  ctor: ClassMethod,
  params: ReadonlyMap<string, Expression>,
) {
  const inits = new Map<string, Expression>();
  for (const stmt of ctor.body.body) {
    if (!t.isExpressionStatement(stmt)) return null;
    const { expression: expr } = stmt;
    if (t.isCallExpression(expr) && t.isSuper(expr.callee)) continue;
    if (!t.isAssignmentExpression(expr, { operator: '=' })) return null;
    const fieldName = thisMemberName(expr.left);
    if (!fieldName) return null;
    const rhs = substituteParams(t.cloneNode(expr.right, true), params);
    if (!t.isExpression(rhs)) return null;
    inits.set(fieldName, rhs);
  }
  return inits;
}

function mixinMembers(
  body: ClassBody,
  params: ReadonlyMap<string, Expression>,
) {
  const fields = new Map<string, ClassProperty>();
  const members: (ClassMethod | ClassProperty)[] = [];
  const methods = new Set<string>();
  let ctorInits: Map<string, Expression> | null = null;
  for (const raw of body.body) {
    if (t.isClassMethod(raw) && raw.kind === CONSTRUCTOR_KIND) {
      const inits = ctorFieldInits(raw, params);
      if (!inits) return null;
      ctorInits = inits;
      continue;
    }
    if (!t.isClassMethod(raw) && !t.isClassProperty(raw)) return null;
    if (raw.computed || !t.isIdentifier(raw.key)) return null;
    const cloned = substituteParams(t.cloneNode(raw, true), params);
    if (!t.isClassMethod(cloned) && !t.isClassProperty(cloned)) return null;
    members.push(cloned);
    if (t.isClassProperty(cloned)) fields.set(raw.key.name, cloned);
    else methods.add(raw.key.name);
  }
  if (ctorInits) {
    for (const [name, init] of ctorInits) {
      const field = fields.get(name);
      if (!field) return null;
      field.value = init;
    }
  }
  return { members, methods };
}

type IImportCopy = {
  program: NodePath<Program>;
  mixinAst: File;
  mixinFile: string;
  consumerFile: string;
  members: readonly Node[];
};

function mixinImportDecl(
  stmt: ImportDeclaration,
  referenced: ReadonlySet<string>,
  copy: IImportCopy,
): ImportDeclaration | null {
  const needed = stmt.specifiers.filter(
    spec =>
      referenced.has(spec.local.name) &&
      !copy.program.scope.hasBinding(spec.local.name),
  );
  if (needed.length === 0) return null;
  const raw = stmt.source.value;
  const spec = raw.startsWith('.')
    ? relativeSpecifier(
        copy.consumerFile,
        resolve(dirname(copy.mixinFile), raw),
      ).replace(/\.[cm]?[jt]sx?$/, '')
    : raw;
  const decl = t.importDeclaration(
    needed.map(s => t.cloneNode(s, true)),
    t.stringLiteral(spec),
  );
  decl.importKind = stmt.importKind;
  return decl;
}

function addMixinImports(copy: IImportCopy): void {
  const referenced = new Set<string>();
  for (const member of copy.members) {
    for (const name of namesIn(member)) referenced.add(name);
  }
  const toInsert: ImportDeclaration[] = [];
  for (const stmt of copy.mixinAst.program.body) {
    if (!t.isImportDeclaration(stmt)) continue;
    const decl = mixinImportDecl(stmt, referenced, copy);
    if (decl) toInsert.push(decl);
  }
  if (toInsert.length === 0) return;
  copy.program.unshiftContainer('body', toInsert);
  copy.program.scope.crawl();
}

function bindExtraParams(
  extraParams: IFunction['params'],
  restArgs: CallExpression['arguments'],
): Map<string, Expression> | null {
  if (extraParams.length !== restArgs.length) return null;
  const paramMap = new Map<string, Expression>();
  for (let i = 0; i < extraParams.length; i += 1) {
    const param = extraParams[i];
    const arg = restArgs[i];
    if (!t.isIdentifier(param) || !t.isExpression(arg)) return null;
    paramMap.set(param.name, arg);
  }
  return paramMap;
}

function rewriteSuperMethodCalls(
  declaration: NodePath<ClassDeclaration>,
  methods: ReadonlySet<string>,
): void {
  traverse(declaration.node, {
    noScope: true,
    MemberExpression(path) {
      const { object, property, computed } = path.node;
      if (computed || !t.isSuper(object) || !t.isIdentifier(property)) return;
      if (!methods.has(property.name)) return;
      path.node.object = t.thisExpression();
    },
  });
}

function collectMixinCall(
  declaration: NodePath<ClassDeclaration>,
  extendsReact: IExtendsReact,
  react: IReactBindings,
  source: IMixinSource | undefined,
): IResolvedMixin | null {
  const { superClass } = declaration.node;
  if (!source || !t.isCallExpression(superClass)) return null;
  const [firstArg, ...restArgs] = superClass.arguments;
  if (!firstArg || !t.isExpression(firstArg)) return null;
  const base: IBaseArg = t.isTSInstantiationExpression(firstArg)
    ? {
        baseExpr: firstArg.expression,
        baseTypeParams: firstArg.typeParameters ?? null,
      }
    : { baseExpr: firstArg, baseTypeParams: null };
  if (!extendsReact(base.baseExpr, react)) return null;
  const target = resolveMixinTarget(declaration, superClass, source);
  if (!target) return null;
  const mixinAst = source.readFile(target.targetFile);
  const found = exportedMixin(mixinAst, target.exported);
  if (!found) return null;
  const [baseParam, ...extraParams] = found.fn.params;
  if (!t.isIdentifier(baseParam)) return null;
  if (!t.isIdentifier(found.body.superClass, { name: baseParam.name }))
    return null;
  const paramMap = bindExtraParams(extraParams, restArgs);
  return paramMap
    ? { base, targetFile: target.targetFile, mixinAst, found, paramMap }
    : null;
}

export function inlineClassMixin(
  declaration: NodePath<ClassDeclaration>,
  extendsReact: IExtendsReact,
  react: IReactBindings,
  source: IMixinSource | undefined,
): boolean {
  const call = collectMixinCall(declaration, extendsReact, react, source);
  if (!call || !source) return false;
  const lowered = mixinMembers(call.found.body.body, call.paramMap);
  if (!lowered) return false;
  const { body: classBody } = declaration.node.body;
  const ownNames = new Set<string>();
  for (const node of classBody) {
    if (!t.isClassMethod(node) && !t.isClassProperty(node)) continue;
    if (t.isIdentifier(node.key)) ownNames.add(node.key.name);
  }
  const scopeParent = declaration.scope.getProgramParent();
  if (scopeParent.path.isProgram()) {
    addMixinImports({
      program: scopeParent.path,
      mixinAst: call.mixinAst,
      mixinFile: call.targetFile,
      consumerFile: source.file,
      members: lowered.members,
    });
  }
  const inherited = lowered.members.filter(
    member => !t.isIdentifier(member.key) || !ownNames.has(member.key.name),
  );
  classBody.unshift(...inherited);
  rewriteSuperMethodCalls(declaration, lowered.methods);
  declaration.node.superClass = call.base.baseExpr;
  declaration.node.superTypeParameters = call.base.baseTypeParams;
  return true;
}
