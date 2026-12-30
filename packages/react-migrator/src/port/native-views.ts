// Follows an import to the `codegenNativeComponent('Name')` behind it: the tag a port renders
import type { NodePath, Scope } from '@babel/traverse';
import type {
  CallExpression,
  ExportNamedDeclaration,
  Expression,
  ImportDeclaration,
  Node,
  Program,
  Statement,
} from '@babel/types';
import {
  DEFAULT_EXPORT,
  babelTypes as t,
  importedNameOf,
  resolveModule,
} from '../source-graph.ts';
import type { IReadFile } from '../source-graph.ts';
import { TYPE_ONLY, unwrapCasts } from './react-shapes.ts';

const CODEGEN_CALL = 'codegenNativeComponent';
const REQUIRE_NATIVE_CALL = 'requireNativeComponent';
const NITRO_HOST_COMPONENT_CALL = 'getHostComponent';
const isNativeViewFactoryName = (name: string): boolean =>
  name === CODEGEN_CALL ||
  name === REQUIRE_NATIVE_CALL ||
  name === NITRO_HOST_COMPONENT_CALL;
const MAX_HOPS = 4;
const HOST_COMPONENT = 'HostComponent';

function selectorReturnType(scope: Scope, init: Node | null | undefined) {
  if (!t.isCallExpression(init) || !t.isIdentifier(init.callee)) return null;
  const selector = scope.getBinding(init.callee.name)?.path;
  if (selector?.isFunctionDeclaration()) {
    const result = selector.node.returnType;
    return t.isTSTypeAnnotation(result) ? result.typeAnnotation : null;
  }
  if (!selector?.isVariableDeclarator() || !t.isIdentifier(selector.node.id))
    return null;
  const annotation = selector.node.id.typeAnnotation;
  return t.isTSTypeAnnotation(annotation) &&
    t.isTSFunctionType(annotation.typeAnnotation)
    ? (annotation.typeAnnotation.typeAnnotation?.typeAnnotation ?? null)
    : null;
}
function aliasHasHost(body: Statement[], aliasName: string): boolean {
  for (const statement of body) {
    const alias = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    if (!t.isTSTypeAliasDeclaration(alias) || alias.id.name !== aliasName)
      continue;
    let found = false;
    t.traverseFast(alias.typeAnnotation, node => {
      if (
        t.isTSTypeReference(node) &&
        t.isIdentifier(node.typeName, { name: HOST_COMPONENT })
      )
        found = true;
    });
    return found;
  }
  return false;
}
function namesHost(
  typeName: string,
  body: Statement[],
  file: string,
  readFile: IReadFile,
): boolean {
  if (typeName === HOST_COMPONENT) return true;
  const declaration = importOf(body, typeName);
  const target = declaration && resolveModule(file, declaration.source.value);
  const imported = declaration?.specifiers.find(
    item => item.local.name === typeName,
  );
  return aliasHasHost(
    target ? readFile(target).program.body : body,
    imported ? importedNameOf(imported) : typeName,
  );
}
function dynamicViewType(name: string, scope: Scope) {
  const binding = scope.getBinding(name);
  if (!binding?.path.isVariableDeclarator()) return null;
  const { id, init } = binding.path.node;
  if (!t.isIdentifier(id)) return null;
  return t.isTSTypeAnnotation(id.typeAnnotation)
    ? id.typeAnnotation.typeAnnotation
    : selectorReturnType(scope, init);
}
export function dynamicNativeViewProps(name: string, scope: Scope) {
  const declared = dynamicViewType(name, scope);
  if (!t.isTSTypeReference(declared)) return null;
  return declared.typeParameters?.params[0] ?? null;
}
export function isDynamicNativeViewTag(
  name: string,
  scope: Scope,
  file: string,
  readFile: IReadFile,
): boolean {
  const declared = dynamicViewType(name, scope);
  if (!declared) return false;
  const program = scope.getProgramParent().path.node;
  if (!t.isProgram(program)) return false;
  const body = program.body;
  let found = false;
  t.traverseFast(declared, node => {
    if (
      t.isTSTypeReference(node) &&
      t.isIdentifier(node.typeName) &&
      namesHost(node.typeName.name, body, file, readFile)
    )
      found = true;
  });
  return found;
}

// The import stays bare for the view config its module registers
export function keepBareImport(
  program: NodePath<Program>,
  local: string,
): NodePath<ImportDeclaration> | null {
  const declaration = program.scope.getBinding(local)?.path.parentPath;
  if (!declaration?.isImportDeclaration()) return null;
  declaration.node.specifiers = declaration.node.specifiers.filter(
    each => each.local.name !== local,
  );
  return declaration;
}

export const isNativeCodegenCall = (node: Node): node is CallExpression =>
  t.isCallExpression(node) &&
  t.isIdentifier(node.callee) &&
  isNativeViewFactoryName(node.callee.name);

// The view name, the spec file it is declared in, and its props type: `codegenNativeComponent<P>`
export type INativeSpec = {
  viewName: string;
  specFile: string;
  propsType: string | null;
};

export function importOf(
  body: Statement[],
  local: string,
): ImportDeclaration | undefined {
  return body.find(
    (statement): statement is ImportDeclaration =>
      t.isImportDeclaration(statement) &&
      statement.specifiers.some(specifier => specifier.local.name === local),
  );
}

type IExportTarget = { local: string } | { expression: Expression } | null;

// Kept apart so `exportTarget` stays flat: one branch per named export form
function namedExportTarget(
  statement: ExportNamedDeclaration,
  name: string,
): IExportTarget {
  if (statement.source) return null;
  if (t.isVariableDeclaration(statement.declaration, { kind: 'const' })) {
    const declarator = statement.declaration.declarations.find(
      each => t.isIdentifier(each.id, { name }) && each.init !== null,
    );
    return declarator?.init ? { expression: declarator.init } : null;
  }
  const specifier = statement.specifiers.find(
    each =>
      t.isExportSpecifier(each) && t.isIdentifier(each.exported, { name }),
  );
  return t.isExportSpecifier(specifier)
    ? { local: specifier.local.name }
    : null;
}

export function exportTarget(body: Statement[], name: string): IExportTarget {
  for (const statement of body) {
    if (name === DEFAULT_EXPORT && t.isExportDefaultDeclaration(statement)) {
      const { declaration } = statement;
      if (t.isIdentifier(declaration)) return { local: declaration.name };
      return t.isExpression(declaration) ? { expression: declaration } : null;
    }
    if (!t.isExportNamedDeclaration(statement)) continue;
    const target = namedExportTarget(statement, name);
    if (target !== null) return target;
  }
  return null;
}

// `import X from './spec'` or `import { X } from './reexport'`: the spec behind it, or null
export function nativeSpecOf(
  file: string,
  local: string,
  readFile: IReadFile,
  hops = 0,
): INativeSpec | null {
  if (hops > MAX_HOPS) return null;
  const body = readFile(file).program.body;
  const declaration = importOf(body, local);
  const target = declaration
    ? resolveModule(file, declaration.source.value)
    : null;
  if (!declaration || !target) return null;
  const name = importedNameOf(
    declaration.specifiers.find(each => each.local.name === local),
  );
  return exportedSpec(target, name, readFile, hops);
}

export function variableInitializer(
  body: Statement[],
  name: string,
  options = { constOnly: false },
): Expression | null {
  for (const statement of body) {
    const decl = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    if (!t.isVariableDeclaration(decl)) continue;
    if (options.constOnly && !t.isVariableDeclaration(decl, { kind: 'const' }))
      continue;
    const hit = decl.declarations.find(
      each => t.isIdentifier(each.id, { name }) && each.init !== null,
    );
    if (hit?.init) return hit.init;
  }
  return null;
}

function requiredModulePath(init: Node | null | undefined): string | null {
  if (
    !t.isCallExpression(init) ||
    !t.isIdentifier(init.callee, { name: 'require' })
  ) {
    return null;
  }
  const [path] = init.arguments;
  return init.arguments.length === 1 && t.isStringLiteral(path)
    ? path.value
    : null;
}

export function requiredDefault(body: Statement[], value: Node): string | null {
  if (!t.isMemberExpression(value, { computed: false })) return null;
  if (!t.isIdentifier(value.property, { name: DEFAULT_EXPORT })) return null;
  const loader = 'require';
  if (
    body.some(statement =>
      Object.hasOwn(t.getOuterBindingIdentifiers(statement), loader),
    )
  ) {
    return null;
  }
  const direct = requiredModulePath(value.object);
  if (direct !== null) return direct;
  if (!t.isIdentifier(value.object)) return null;
  const objectName = value.object.name;
  let source: string | null = null;
  for (const statement of body) {
    if (!t.isVariableDeclaration(statement, { kind: 'const' })) continue;
    const init = statement.declarations.find(each =>
      t.isIdentifier(each.id, { name: objectName }),
    )?.init;
    const resolved = requiredModulePath(init);
    if (resolved !== null) source = resolved;
  }
  return source;
}

function reExportedView(body: Statement[], name: string) {
  for (const statement of body) {
    if (!t.isExportNamedDeclaration(statement) || !statement.source) continue;
    if (statement.exportKind === TYPE_ONLY) continue;
    for (const item of statement.specifiers) {
      if (!t.isExportSpecifier(item) || item.exportKind === TYPE_ONLY) continue;
      if (!t.isIdentifier(item.exported, { name })) continue;
      return { source: statement.source.value, local: item.local.name };
    }
  }
  return null;
}

function importedSpec(
  file: string,
  link: { source: string; local: string },
  readFile: IReadFile,
  hops: number,
): INativeSpec | null {
  const target = resolveModule(file, link.source);
  return target ? exportedSpec(target, link.local, readFile, hops + 1) : null;
}

export function exportedSpec(
  target: string,
  name: string,
  readFile: IReadFile,
  hops: number,
): INativeSpec | null {
  if (hops > MAX_HOPS) return null;
  const body = readFile(target).program.body;
  const exported = exportTarget(body, name);
  if (exported === null) {
    const link = reExportedView(body, name);
    return link ? importedSpec(target, link, readFile, hops) : null;
  }
  if (!('expression' in exported)) {
    const alias = variableInitializer(body, exported.local, {
      constOnly: true,
    });
    const original = alias && unwrapCasts(alias);
    const local = t.isIdentifier(original) ? original.name : exported.local;
    return nativeSpecOf(target, local, readFile, hops + 1);
  }
  const call = unwrapCasts(exported.expression);
  if (t.isIdentifier(call))
    return nativeSpecOf(target, call.name, readFile, hops + 1);
  const required = requiredDefault(body, call);
  if (required) {
    return importedSpec(
      target,
      { source: required, local: DEFAULT_EXPORT },
      readFile,
      hops,
    );
  }
  if (!isNativeCodegenCall(call)) return null;
  const [viewName] = call.arguments;
  if (!t.isStringLiteral(viewName)) return null;
  const typeArgument = call.typeParameters?.params[0];
  const propsType =
    t.isTSTypeReference(typeArgument) && t.isIdentifier(typeArgument.typeName)
      ? typeArgument.typeName.name
      : null;
  return { viewName: viewName.value, specFile: target, propsType };
}
