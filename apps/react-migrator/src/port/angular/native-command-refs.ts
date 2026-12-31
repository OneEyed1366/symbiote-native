// Align web/base native-command stub ref types with their sibling .native spec's IHostInstance
import { existsSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  FunctionExpression,
  Program,
  Statement,
  TSInterfaceDeclaration,
  TSType,
  VariableDeclarator,
} from '@babel/types';
import {
  babelTypes as t,
  resolveModule,
  type IReadFile,
} from '../../source-graph.ts';
import { hostNodeType, isHostArgument } from '../host-ref-types.ts';

const ANGULAR_ADAPTER = '@symbiote-native/angular';
const COMMANDS_EXPORT = 'Commands';
const REF_TYPES = ['ElementRef', 'ComponentRef'] as const;
const REF_TYPE_NAMES: ReadonlySet<string> = new Set<(typeof REF_TYPES)[number]>(
  REF_TYPES,
);
const NATIVE_EXTS = [
  '.native.ts',
  '.native.tsx',
  '.native.js',
  '.native.jsx',
] as const;

function typeRefName(typeName: TSType): string {
  if (!t.isTSTypeReference(typeName)) return '';
  if (t.isIdentifier(typeName.typeName)) return typeName.typeName.name;
  return t.isTSQualifiedName(typeName.typeName)
    ? typeName.typeName.right.name
    : '';
}

function requirePathOf(stmt: Statement, name: string): string | null {
  if (!t.isVariableDeclaration(stmt)) return null;
  const hit = stmt.declarations.find(
    d => t.isIdentifier(d.id, { name }) && t.isCallExpression(d.init),
  );
  if (!hit || !t.isCallExpression(hit.init)) return null;
  const { callee, arguments: args } = hit.init;
  const isLocalRequire =
    t.isIdentifier(callee, { name: 'require' }) &&
    args.length === 1 &&
    t.isStringLiteral(args[0]);
  if (!isLocalRequire || !t.isStringLiteral(args[0])) return null;
  return args[0].value.startsWith('.') ? args[0].value : null;
}

export function readSiblingNativeBody(
  file: string,
  readFile: IReadFile,
): { path: string; body: Statement[] } | null {
  const stem = basename(file, extname(file));
  if (/\.(native|ios|android)$/.test(stem)) return null;
  const dir = dirname(file);
  for (const ext of NATIVE_EXTS) {
    const candidate = join(dir, `${stem}${ext}`);
    if (!existsSync(candidate)) continue;
    try {
      return { path: candidate, body: readFile(candidate).program.body };
    } catch {
      return null;
    }
  }
  return null;
}

function commandsModuleName(decl: VariableDeclarator): string | null {
  const { init } = decl;
  if (!t.isMemberExpression(init, { computed: false })) return null;
  if (!t.isIdentifier(init.object)) return null;
  if (!t.isIdentifier(init.property, { name: COMMANDS_EXPORT })) return null;
  return init.object.name;
}

function commandSpecPathOf(
  nativeBody: Statement[],
  nativeFile: string,
  exportName: string,
): string | null {
  for (const stmt of nativeBody) {
    if (!t.isExportNamedDeclaration(stmt)) continue;
    if (!t.isVariableDeclaration(stmt.declaration)) continue;
    const decl = stmt.declaration.declarations.find(d =>
      t.isIdentifier(d.id, { name: exportName }),
    );
    const modName = decl ? commandsModuleName(decl) : null;
    if (modName === null) continue;
    const spec = nativeBody
      .map(inner => requirePathOf(inner, modName))
      .find(value => value !== null);
    if (spec !== undefined && spec !== null)
      return resolveModule(nativeFile, spec);
  }
  return null;
}

function isHostRefParamType(
  type: TSType | undefined,
  specProgram: Program,
): boolean {
  if (!type) return false;
  if (t.isTSUnionType(type)) {
    return type.types.some(each => isHostRefParamType(each, specProgram));
  }
  if (!t.isTSTypeReference(type)) return false;
  const name = typeRefName(type);
  if (name === 'IHostInstance') return true;
  if (!REF_TYPE_NAMES.has(name)) return false;
  const [arg] = type.typeParameters?.params ?? [];
  return arg !== undefined && isHostArgument(arg, specProgram);
}

function declaratorInterfaceName(decl: VariableDeclarator): string | null {
  if (
    t.isCallExpression(decl.init) &&
    t.isIdentifier(decl.init.callee, { name: 'codegenNativeCommands' }) &&
    t.isTSTypeParameterInstantiation(decl.init.typeParameters)
  ) {
    const [first] = decl.init.typeParameters.params;
    return first ? typeRefName(first) || null : null;
  }
  if (
    t.isIdentifier(decl.id, { name: COMMANDS_EXPORT }) &&
    t.isTSTypeAnnotation(decl.id.typeAnnotation)
  ) {
    return typeRefName(decl.id.typeAnnotation.typeAnnotation) || null;
  }
  return null;
}

function commandsInterfaceName(specBody: Statement[]): string | null {
  for (const stmt of specBody) {
    const decl = t.isExportNamedDeclaration(stmt) ? stmt.declaration : stmt;
    if (!t.isVariableDeclaration(decl)) continue;
    const found = decl.declarations
      .map(declaratorInterfaceName)
      .find(name => name !== null);
    if (found !== undefined && found !== null) return found;
  }
  return null;
}

function hostRefCommandMethods(specProgram: Program): Set<string> {
  const methods = new Set<string>();
  const ifaceName = commandsInterfaceName(specProgram.body);
  if (!ifaceName) return methods;
  const iface = specProgram.body
    .map(stmt => (t.isExportNamedDeclaration(stmt) ? stmt.declaration : stmt))
    .find(
      (decl): decl is TSInterfaceDeclaration =>
        t.isTSInterfaceDeclaration(decl) && decl.id.name === ifaceName,
    );
  if (!iface) return methods;
  for (const member of iface.body.body) {
    if (!t.isTSPropertySignature(member) || !t.isIdentifier(member.key))
      continue;
    const fn = member.typeAnnotation?.typeAnnotation;
    if (!t.isTSFunctionType(fn) || fn.parameters.length === 0) continue;
    const [first] = fn.parameters;
    const paramType = t.isTSTypeAnnotation(first.typeAnnotation)
      ? first.typeAnnotation.typeAnnotation
      : undefined;
    if (isHostRefParamType(paramType, specProgram)) {
      methods.add(member.key.name);
    }
  }
  return methods;
}

function isReactComponentType(type: TSType): boolean {
  if (!t.isTSTypeReference(type)) return false;
  if (t.isIdentifier(type.typeName, { name: 'Component' })) return true;
  return (
    t.isTSQualifiedName(type.typeName) &&
    t.isIdentifier(type.typeName.left, { name: 'React' }) &&
    t.isIdentifier(type.typeName.right, { name: 'Component' })
  );
}

function replaceReactComponentParam(
  fn: ArrowFunctionExpression | FunctionExpression,
  adapter: string,
): boolean {
  const [first] = fn.params;
  if (
    !first ||
    !t.isIdentifier(first) ||
    !t.isTSTypeAnnotation(first.typeAnnotation)
  ) {
    return false;
  }
  const type = first.typeAnnotation.typeAnnotation;
  if (isReactComponentType(type)) {
    first.typeAnnotation.typeAnnotation = hostNodeType(adapter);
    return true;
  }
  if (!t.isTSUnionType(type)) return false;
  let changed = false;
  type.types = type.types.map(member => {
    if (!isReactComponentType(member)) return member;
    changed = true;
    return hostNodeType(adapter);
  });
  return changed;
}

function rewriteCommandObject(
  init: Statement | VariableDeclarator,
  native: { path: string; body: Statement[] },
  readFile: IReadFile,
  adapter: string,
): void {
  if (!t.isVariableDeclarator(init) || !t.isIdentifier(init.id)) return;
  if (!t.isObjectExpression(init.init)) return;
  const specPath = commandSpecPathOf(native.body, native.path, init.id.name);
  if (!specPath) return;
  let specProgram: Program;
  try {
    specProgram = readFile(specPath).program;
  } catch {
    return;
  }
  const methods = hostRefCommandMethods(specProgram);
  if (methods.size === 0) return;
  for (const prop of init.init.properties) {
    if (!t.isObjectProperty(prop) || !t.isIdentifier(prop.key)) continue;
    if (!methods.has(prop.key.name)) continue;
    if (
      t.isArrowFunctionExpression(prop.value) ||
      t.isFunctionExpression(prop.value)
    ) {
      replaceReactComponentParam(prop.value, adapter);
    }
  }
}

export function alignAngularNativeCommandRefs(
  program: NodePath<Program>,
  file: string,
  readFile: IReadFile,
  adapter = ANGULAR_ADAPTER,
): void {
  const native = readSiblingNativeBody(file, readFile);
  if (!native) return;
  for (const stmt of program.node.body) {
    if (!t.isExportNamedDeclaration(stmt)) continue;
    if (!t.isVariableDeclaration(stmt.declaration)) continue;
    for (const decl of stmt.declaration.declarations) {
      rewriteCommandObject(decl, native, readFile, adapter);
    }
  }
}
