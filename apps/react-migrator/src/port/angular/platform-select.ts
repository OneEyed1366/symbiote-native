// Widen Platform.select over distinct ported Angular component classes to a union type
import type { NodePath } from '@babel/traverse';
import type { ObjectExpression, Program, Statement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { TYPE_ONLY } from '../vue-sfc/sfc-imports.ts';

const MODULE_BINDING = 'module';
const PLATFORM_SOURCES: ReadonlySet<string> = new Set([
  'react-native',
  '@symbiote-native/angular',
]);

function portedComponentClasses(body: Statement[]): Set<string> {
  const names = new Set<string>();
  for (const stmt of body) {
    const inner =
      t.isExportNamedDeclaration(stmt) || t.isExportDefaultDeclaration(stmt)
        ? stmt.declaration
        : stmt;
    if (
      t.isClassDeclaration(inner) &&
      inner.id &&
      t.isIdentifier(inner.superClass, { name: 'PortedElement' })
    ) {
      names.add(inner.id.name);
    }
  }
  return names;
}

function isPlatformImportBinding(callPath: NodePath, name: string): boolean {
  const binding = callPath.scope.getBinding(name);
  if (!binding || binding.kind !== MODULE_BINDING) return false;
  const specifier = binding.path.node;
  if (!t.isImportSpecifier(specifier)) return false;
  if (specifier.importKind === TYPE_ONLY) return false;
  const imported = t.isIdentifier(specifier.imported)
    ? specifier.imported.name
    : specifier.imported.value;
  if (imported !== 'Platform') return false;
  const decl = binding.path.parent;
  return (
    t.isImportDeclaration(decl) &&
    decl.importKind !== TYPE_ONLY &&
    PLATFORM_SOURCES.has(decl.source.value)
  );
}

function componentUnionNames(
  spec: ObjectExpression,
  callPath: NodePath,
  components: ReadonlySet<string>,
): string[] | null {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const prop of spec.properties) {
    if (!t.isObjectProperty(prop)) return null;
    if (!t.isIdentifier(prop.value)) return null;
    const { name } = prop.value;
    if (!components.has(name)) return null;
    const binding = callPath.scope.getBinding(name);
    if (!binding || !t.isClassDeclaration(binding.path.node)) return null;
    if (!seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  }
  return names.length >= 2 ? names : null;
}

export function widenAngularPlatformSelect(program: NodePath<Program>): void {
  const components = portedComponentClasses(program.node.body);
  if (components.size < 2) return;
  program.traverse({
    CallExpression(callPath) {
      const { callee, arguments: args, typeParameters } = callPath.node;
      if (typeParameters) return;
      if (args.length !== 1 || !t.isObjectExpression(args[0])) return;
      if (!t.isMemberExpression(callee, { computed: false })) return;
      if (!t.isIdentifier(callee.object)) return;
      if (!t.isIdentifier(callee.property, { name: 'select' })) return;
      if (!isPlatformImportBinding(callPath, callee.object.name)) return;
      const names = componentUnionNames(args[0], callPath, components);
      if (!names) return;
      callPath.node.typeParameters = t.tsTypeParameterInstantiation([
        t.tsUnionType(names.map(name => t.tsTypeQuery(t.identifier(name)))),
      ]);
    },
  });
}
