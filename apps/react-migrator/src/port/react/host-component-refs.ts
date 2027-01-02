import type { NodePath } from '@babel/traverse';
import type { Program } from '@babel/types';
import { babelTypes as t, type IReadFile } from '../../source-graph.ts';
import { isNativeImport } from '../native-value-imports.ts';
import { importOf, nativeSpecOf } from '../native-views.ts';
import { isReactType } from '../native-element-ref.ts';
import { isLocalTypeReference } from '../open-types.ts';
import type { IReactBindings } from '../react-shapes.ts';
import { hostNodeType } from '../react-types.ts';

const SPEC_SOURCE = /NativeComponent(\.[jt]sx?)?$/;
const HOST_COMPONENT = 'HostComponent';
const REF_TYPE_NAMES = ['ComponentRef', 'ElementRef'] as const;
const REF_TYPES: ReadonlySet<string> = new Set<(typeof REF_TYPE_NAMES)[number]>(
  REF_TYPE_NAMES,
);

function localHostComponents(program: NodePath<Program>): Set<string> {
  const declarators = program.get('body').flatMap(statement => {
    const declaration = statement.isExportNamedDeclaration()
      ? statement.get('declaration')
      : statement;
    return declaration.isVariableDeclaration()
      ? declaration.get('declarations')
      : [];
  });
  const names = new Set<string>();
  for (const declarator of declarators) {
    const { id, init } = declarator.node;
    if (!t.isIdentifier(id) || !t.isTSAsExpression(init)) continue;
    if (!t.isIdentifier(init.expression)) continue;
    const source =
      importOf(program.node.body, init.expression.name)?.source.value ?? '';
    if (!SPEC_SOURCE.test(source)) continue;
    const type = init.typeAnnotation;
    if (!t.isTSTypeReference(type) || !t.isIdentifier(type.typeName)) continue;
    const name = type.typeName.name;
    if (
      name === HOST_COMPONENT &&
      isNativeImport(declarator.scope, name, HOST_COMPONENT)
    ) {
      names.add(id.name);
    }
  }
  return names;
}

function isImportedHostComponent(
  path: NodePath,
  name: string,
  source: { file: string; readFile: IReadFile } | undefined,
  cache: Map<string, boolean>,
): boolean {
  if (!source) return false;
  const binding = path.scope.getBinding(name);
  if (
    binding &&
    !binding.path.isImportDefaultSpecifier() &&
    !binding.path.isImportSpecifier()
  ) {
    return false;
  }
  const cached = cache.get(name);
  if (cached !== undefined) return cached;
  const isNative = nativeSpecOf(source.file, name, source.readFile) !== null;
  cache.set(name, isNative);
  return isNative;
}

// Local or imported `as HostComponent<...>` keeps RN's element type under `ComponentRef<typeof X>`
export function retypeLocalHostComponentRefs(
  program: NodePath<Program>,
  react: IReactBindings,
  adapter: string,
  source?: { file: string; readFile: IReadFile },
): void {
  const locals = localHostComponents(program);
  if (locals.size === 0 && !source) return;
  const importedCache = new Map<string, boolean>();
  program.traverse({
    TSTypeReference(path) {
      if (isLocalTypeReference(path.get('typeName'))) return;
      if (!isReactType(path, react, name => REF_TYPES.has(name))) return;
      const typeParams = path.get('typeParameters');
      if (
        Array.isArray(typeParams) ||
        !typeParams.isTSTypeParameterInstantiation()
      )
        return;
      const [argPath] = typeParams.get('params');
      if (!argPath) return;
      const argument = argPath.node;
      if (t.isTSTypeQuery(argument) && t.isIdentifier(argument.exprName)) {
        const target = argument.exprName.name;
        if (
          locals.has(target) ||
          isImportedHostComponent(path, target, source, importedCache)
        ) {
          path.replaceWith(hostNodeType(adapter));
        }
        return;
      }
      if (
        argPath.isTSTypeReference() &&
        !argPath.node.typeParameters &&
        isReactType(argPath, react, name => name === 'ComponentType')
      ) {
        path.replaceWith(hostNodeType(adapter));
      }
    },
  });
}
