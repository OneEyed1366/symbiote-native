import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  FunctionDeclaration,
  Program,
  Statement,
  TSType,
} from '@babel/types';
import {
  babelTypes as t,
  findImportTarget,
  importedNameOf,
  resolveModule,
  type IReadFile,
} from '../source-graph.ts';
import { attrsType, KEEP_TYPE_ARGUMENT } from './codegen.ts';
import { isHookName } from './react-shapes.ts';
import { REANIMATED_MODULE } from './reanimated-package.ts';

// `SharedValue.value` holds the payload, so only the caller should read it
const reanimatedCalls = new WeakSet<CallExpression>();
const reanimatedWrappers = new WeakSet<FunctionDeclaration>();
const HANDLER = 'useHandler';
const DERIVED = 'useDerivedValue';
const REACTION = 'useAnimatedReaction';
const ANIMATED_PROPS = 'useAnimatedProps';
const dependencyIndex = new Map([
  [HANDLER, 1],
  [DERIVED, 1],
  ['useAnimatedStyle', 1],
  [REACTION, 2],
  [ANIMATED_PROPS, 1],
]);

function reanimatedHookOf(site: NodePath, type: TSType): string | null {
  if (!t.isTSTypeQuery(type) || !t.isIdentifier(type.exprName)) return null;
  const binding = site.scope.getBinding(type.exprName.name)?.path;
  if (!binding?.isImportSpecifier()) return null;
  const declaration = binding.parentPath?.node;
  if (!t.isImportDeclaration(declaration)) return null;
  return declaration.source.value === REANIMATED_MODULE
    ? importedNameOf(binding.node)
    : null;
}

export function reanimatedRequiredParams(
  type: TSType,
  site: NodePath,
): number | null {
  const hook = reanimatedHookOf(site, type);
  return hook === null ? null : (dependencyIndex.get(hook) ?? null);
}

const TYPE_PARAM_SPECS = new Map<
  string,
  readonly { base: string; bound?: () => TSType }[]
>([
  [
    HANDLER,
    [
      { base: 'Event', bound: () => t.tsObjectKeyword() },
      { base: 'Context', bound: attrsType },
    ],
  ],
  [DERIVED, [{ base: 'Value' }]],
  [REACTION, [{ base: 'Value' }]],
]);

// Native wrappers ignore the web dependency list but callers can still pass it
export function restoreDependencies(
  site: NodePath,
  fn: FunctionDeclaration,
  type: TSType,
): void {
  const hook = reanimatedHookOf(site, type);
  if (hook === null || !t.isTSTypeQuery(type)) return;
  reanimatedWrappers.add(fn);
  const specs = type.typeParameters ? [] : (TYPE_PARAM_SPECS.get(hook) ?? []);
  if (specs.length) {
    const parameters = specs.map(({ base, bound }) =>
      t.tsTypeParameter(
        bound ? bound() : null,
        null,
        site.scope.generateUidIdentifier(base).name,
      ),
    );
    fn.typeParameters = t.tsTypeParameterDeclaration(parameters);
    type.typeParameters = t.tsTypeParameterInstantiation(
      parameters.map(param => t.tsTypeReference(t.identifier(param.name))),
    );
  }
  if (dependencyIndex.get(hook) !== fn.params.length) return;
  if (!fn.params.every(param => t.isIdentifier(param))) return;
  const dependencies = site.scope.generateUidIdentifier('dependencies');
  dependencies.optional = true;
  fn.params.push(dependencies);
}

// Kept apart so re-export traversal stays flat: one check per export form
function reexportTarget(
  statement: Statement,
  exportedName: string,
): { target: string; local: string } | null {
  if (t.isExportAllDeclaration(statement)) {
    return { target: statement.source.value, local: exportedName };
  }
  if (!t.isExportNamedDeclaration(statement) || !statement.source) return null;
  for (const specifier of statement.specifiers) {
    if (!t.isExportSpecifier(specifier)) continue;
    const exported = t.isIdentifier(specifier.exported)
      ? specifier.exported.name
      : specifier.exported.value;
    if (exported === exportedName) {
      return { target: statement.source.value, local: specifier.local.name };
    }
  }
  return null;
}

function wrapperTarget(
  body: readonly Statement[],
  statement: Statement,
  exportedName: string,
): { target: string; local: string } | null {
  if (
    !t.isExportNamedDeclaration(statement) ||
    !t.isVariableDeclaration(statement.declaration)
  )
    return null;
  for (const decl of statement.declaration.declarations) {
    if (!t.isIdentifier(decl.id) || decl.id.name !== exportedName) continue;
    const ann = decl.id.typeAnnotation;
    if (!t.isTSTypeAnnotation(ann) || !t.isTSTypeQuery(ann.typeAnnotation))
      continue;
    if (!t.isIdentifier(ann.typeAnnotation.exprName)) continue;
    const found = findImportTarget(body, ann.typeAnnotation.exprName.name);
    return found ? { target: found.module, local: found.imported } : null;
  }
  return null;
}

function isReanimatedReexport(
  file: string,
  exportedName: string,
  readFile: IReadFile,
  seen: Set<string> = new Set(),
): boolean {
  const key = `${file}:${exportedName}`;
  if (seen.has(key)) return false;
  seen.add(key);
  const body = readFile(file).program.body;
  for (const statement of body) {
    const match =
      reexportTarget(statement, exportedName) ??
      wrapperTarget(body, statement, exportedName);
    if (!match) continue;
    if (match.target === REANIMATED_MODULE) return true;
    const next = resolveModule(file, match.target);
    if (next && isReanimatedReexport(next, match.local, readFile, seen))
      return true;
  }
  return false;
}

function isReanimatedImport(
  declaration: NodePath,
  imported: string,
  source?: { file: string; readFile: IReadFile },
): boolean {
  if (!declaration.isImportDeclaration()) return false;
  const moduleName = declaration.node.source.value;
  if (moduleName === REANIMATED_MODULE) return true;
  if (!source || !moduleName.startsWith('.')) return false;
  const target = resolveModule(source.file, moduleName);
  return (
    target !== null && isReanimatedReexport(target, imported, source.readFile)
  );
}

// A null initializer alone loses the payload type when the SFC strips annotations
function markReanimatedCall(reference: NodePath, imported: string): void {
  const call = reference.parentPath;
  if (!call?.isCallExpression() || call.node.callee !== reference.node) return;
  reanimatedCalls.add(call.node);
  if (imported === 'useSharedValue' && call.node.typeParameters)
    call.node.extra = { ...call.node.extra, [KEEP_TYPE_ARGUMENT]: true };
}

function reanimatedBinding(
  path: NodePath,
  name: string,
  source?: { file: string; readFile: IReadFile },
): string | null {
  if (path.isVariableDeclarator()) {
    const statement = path.parentPath.parentPath;
    if (!statement?.isExportNamedDeclaration()) return null;
    const program = path.scope.getProgramParent().path;
    if (!program.isProgram()) return null;
    const wrapper = wrapperTarget(program.node.body, statement.node, name);
    return wrapper?.target === REANIMATED_MODULE ? wrapper.local : null;
  }
  if (!path.isImportSpecifier()) return null;
  const imported = importedNameOf(path.node);
  if (!isHookName(imported)) return null;
  return isReanimatedImport(path.parentPath, imported, source)
    ? imported
    : null;
}

export function classifyReanimatedHooks(
  program: NodePath<Program>,
  source?: { file: string; readFile: IReadFile },
): void {
  for (const binding of Object.values(program.scope.bindings)) {
    const specifier = binding.path;
    const imported = reanimatedBinding(
      specifier,
      binding.identifier.name,
      source,
    );
    if (!imported) continue;
    for (const reference of binding.referencePaths)
      markReanimatedCall(reference, imported);
  }
}

export const isReanimatedHook = (call: CallExpression): boolean =>
  reanimatedCalls.has(call);

export const isReanimatedWrapper = (fn: FunctionDeclaration): boolean =>
  reanimatedWrappers.has(fn);
