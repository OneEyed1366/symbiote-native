import { parse } from '@babel/parser';
import type { NodePath } from '@babel/traverse';
import type {
  ImportDeclaration,
  Program,
  Statement,
  TSType,
  TSTypeParameterInstantiation,
} from '@babel/types';
import {
  babelTypes as t,
  importedNameOf,
  resolveModule,
  someNode,
} from '../source-graph.ts';
import {
  exportedSpec,
  isNativeCodegenCall,
  nativeSpecOf,
  requiredDefault,
} from './native-views.ts';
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

function isTypeNameReferenced(
  program: NodePath<Program>,
  declaration: NodePath<ImportDeclaration>,
  name: string,
): boolean {
  if (declaration.scope.getBinding(name)?.referenced) return true;
  return someNode(
    program.node,
    node =>
      t.isTSTypeReference(node) && t.isIdentifier(node.typeName, { name }),
  );
}

// A removed consumer should leave its original specifier available to import pruning
function projectPropsImport(
  program: NodePath<Program>,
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
    if (!isTypeNameReferenced(program, declaration, original)) continue;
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

export const isCodegenSpecFile = (program: Program): boolean =>
  someNode(
    program,
    node =>
      t.isCallExpression(node) &&
      t.isIdentifier(node.callee, { name: 'codegenNativeComponent' }),
  );

export function projectCodegenEvents(site: INativeTypeSite): void {
  const { file, program, state } = site;
  if (isCodegenSpecFile(program.node)) return;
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
    if (
      projectPropsImport(program, declaration, propsType, state.adapterModule)
    )
      hasProjectedProps = true;
  }
  if (hasProjectedProps) retargetNativeEventAnnotations(site);
}

const FC_SHORT = 'FC' as const;
const FC_FULL = 'FunctionComponent' as const;

function singleFcParams(type: TSType): TSTypeParameterInstantiation[] {
  const isRef = t.isTSTypeReference(type);
  const isImport = t.isTSImportType(type);
  const params = isRef || isImport ? type.typeParameters : undefined;
  if (params?.params.length !== 1) return [];
  const names: readonly string[] = isImport
    ? ['Component', 'FunctionalComponent', 'DefineSetupFnComponent']
    : [FC_SHORT, FC_FULL];
  const refName =
    isRef && t.isTSTypeReference(type) ? type.typeName : undefined;
  const importName =
    isImport && t.isTSImportType(type) ? type.qualifier : undefined;
  const nameNode = refName ?? importName;
  const bare = t.isTSQualifiedName(nameNode) ? nameNode.right : nameNode;
  if (!t.isIdentifier(bare)) return [];
  return names.includes(bare.name) ? [params] : [];
}

function hasExportedName(body: readonly Statement[], name: string): boolean {
  return body.some(statement => {
    if (!t.isExportNamedDeclaration(statement)) return false;
    const { declaration, specifiers } = statement;
    if (
      (t.isTSInterfaceDeclaration(declaration) ||
        t.isTSTypeAliasDeclaration(declaration)) &&
      declaration.id.name === name
    )
      return true;
    return specifiers.some(
      spec =>
        t.isExportSpecifier(spec) && t.isIdentifier(spec.exported, { name }),
    );
  });
}

function widenSpecParams(
  paramsList: readonly TSTypeParameterInstantiation[],
  specPath: string,
  propsType: string,
): void {
  const specProps = t.tsImportType(
    t.stringLiteral(specPath),
    t.identifier(propsType),
  );
  const keysOfProps = t.tsTypeOperator(
    t.cloneNode(paramsList[0].params[0], true),
  );
  keysOfProps.operator = 'keyof';
  const omitted = t.tsTypeReference(
    t.identifier('Omit'),
    t.tsTypeParameterInstantiation([specProps, keysOfProps]),
  );
  const fromSpec = t.tsTypeReference(
    t.identifier('Partial'),
    t.tsTypeParameterInstantiation([omitted]),
  );
  for (const params of paramsList)
    params.params[0] = t.tsIntersectionType([
      params.params[0],
      t.cloneNode(fromSpec, true),
    ]);
}

// A native spec default bound to a narrower `FC<P>` also accepts the spec's optional props
export function includeSpecBindingProps(
  program: NodePath<Program>,
  file: string,
  state: IPackageState,
): void {
  program.traverse({
    VariableDeclarator(path) {
      if (path.scope !== path.scope.getProgramParent()) return;
      const { init } = path.node;
      if (!init) return;
      const specPath = requiredDefault(program.node.body, init);
      if (specPath === null || !t.isIdentifier(path.node.id)) return;
      const specFile = resolveModule(file, specPath);
      const spec = specFile
        ? exportedSpec(specFile, 'default', state.readFile, 0)
        : null;
      if (!spec?.propsType || !specFile) return;
      if (
        !hasExportedName(state.readFile(specFile).program.body, spec.propsType)
      )
        return;
      const annotation = path.node.id.typeAnnotation;
      if (!t.isTSTypeAnnotation(annotation)) return;
      const type = annotation.typeAnnotation;
      const lists = (t.isTSUnionType(type) ? type.types : [type]).map(
        singleFcParams,
      );
      if (!lists.every(list => list.length === 1)) return;
      widenSpecParams(lists.flat(), specPath, spec.propsType);
    },
  });
}
