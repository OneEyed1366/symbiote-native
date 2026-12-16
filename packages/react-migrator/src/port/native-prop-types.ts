import { parse } from '@babel/parser';
import type { NodePath } from '@babel/traverse';
import type { ImportDeclaration, Program, Statement } from '@babel/types';
import {
  babelTypes as t,
  importedNameOf,
  resolveModule,
  someNode,
} from '../source-graph.ts';
import { isNativeCodegenCall, nativeSpecOf } from './native-views.ts';
import { REACT_NATIVE_MODULE, TYPE_ONLY } from './vue-sfc/sfc-imports.ts';

import type { IPackageState } from './vue-sfc/sfc-imports.ts';

type INativeTypeSite = {
  file: string;
  program: NodePath<Program>;
  state: IPackageState;
};
const NATIVE_EVENT = 'NativeSyntheticEvent';
const ENGINE_EVENT = 'INativeSyntheticEvent';
const generatedProps = new WeakMap<Statement, string>();

// Codegen still reads the original spec. The adapter's consumer sees engine events
function eventProps(name: string, raw: string, adapter: string) {
  const source = `type ${name} = {
    [Key in keyof ${raw}]: ${raw}[Key] extends infer Handler
      ? Handler extends (event: infer Event, ...rest: infer Rest) => infer Result
        ? Event extends import('${REACT_NATIVE_MODULE}').${NATIVE_EVENT}<infer Payload>
          ? (event: import(${JSON.stringify(adapter)}).${ENGINE_EVENT}<Payload>, ...rest: Rest) => Result
          : Handler
        : Handler
      : never;
  };`;
  return parse(source, { sourceType: 'module', plugins: ['typescript'] })
    .program.body;
}

function retargetNativeEventAnnotations({
  program,
  state,
}: INativeTypeSite): void {
  program.traverse({
    TSTypeReference(path) {
      const { typeName, typeParameters } = path.node;
      if (!t.isTSQualifiedName(typeName) || !t.isIdentifier(typeName.left))
        return;
      if (typeName.right.name !== NATIVE_EVENT) return;
      const binding = path.scope.getBinding(typeName.left.name);
      if (!binding?.path.isImportNamespaceSpecifier()) return;
      const declaration = binding.path.parentPath?.node;
      if (
        !t.isImportDeclaration(declaration) ||
        declaration.source.value !== REACT_NATIVE_MODULE
      )
        return;
      const source = t.stringLiteral(state.adapterModule);
      path.replaceWith(
        t.tsImportType(source, t.identifier(ENGINE_EVENT), typeParameters),
      );
    },
  });
}

// A removed consumer should leave its original specifier available to import pruning
function projectPropsImport(
  declaration: NodePath<ImportDeclaration>,
  propsType: string,
  adapter: string,
) {
  let hasProjection = false;
  for (const specifier of declaration.node.specifiers) {
    if (
      !t.isImportSpecifier(specifier) ||
      importedNameOf(specifier) !== propsType
    )
      continue;
    const original = specifier.local.name;
    if (!declaration.scope.getBinding(original)?.referenced) continue;
    specifier.local = declaration.scope.generateUidIdentifier(
      `${original}Codegen`,
    );
    const projected = eventProps(original, specifier.local.name, adapter);
    insertProjectedProps(declaration, specifier.local.name, projected);
    hasProjection = true;
  }
  return hasProjection;
}

export function insertProjectedProps(
  declaration: NodePath<ImportDeclaration>,
  raw: string,
  projected: Statement[],
): void {
  for (const alias of projected) generatedProps.set(alias, raw);
  declaration.insertAfter(projected);
}

// An SFC may drop the last reference when it moves the component out of the module
export function pruneCodegenProjections(
  program: NodePath<Program>,
  names: Set<string>,
): void {
  for (const declaration of program.get('body')) {
    if (
      !declaration.isTSTypeAliasDeclaration() ||
      names.has(declaration.node.id.name)
    )
      continue;
    const raw = generatedProps.get(declaration.node);
    if (raw === undefined) continue;
    names.delete(raw);
    declaration.remove();
  }
}

export function isCodegenModule(program: Program): boolean {
  return someNode(program, isNativeCodegenCall);
}

export function projectCodegenEvents(site: INativeTypeSite): void {
  const { file, program, state } = site;
  if (isCodegenModule(program.node)) return;
  const { body } = state.readFile(file).program;
  const specifiers = body.flatMap(statement => {
    const isValueImport =
      t.isImportDeclaration(statement) && statement.importKind !== TYPE_ONLY;
    return isValueImport ? statement.specifiers : [];
  });
  const specs = new Map<string, string>();
  for (const specifier of specifiers) {
    const spec = nativeSpecOf(file, specifier.local.name, state.readFile);
    if (spec?.propsType) specs.set(spec.specFile, spec.propsType);
  }
  if (specs.size === 0) return;
  let hasProjectedProps = false;
  for (const declaration of program.get('body')) {
    if (!declaration.isImportDeclaration()) continue;
    const target = resolveModule(file, declaration.node.source.value);
    const propsType = target === null ? undefined : specs.get(target);
    if (propsType === undefined) continue;
    if (projectPropsImport(declaration, propsType, state.adapterModule))
      hasProjectedProps = true;
  }
  if (hasProjectedProps) retargetNativeEventAnnotations(site);
}
