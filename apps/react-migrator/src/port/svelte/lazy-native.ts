// Lazy RN classes name their native view through the type import, not the local variable name
import type { NodePath } from '@babel/traverse';
import { babelTypes as t, importedNameOf } from '../../source-graph.ts';
import { REACT_NATIVE_MODULE } from '../vue-sfc/sfc-imports.ts';

const NATIVE_VIEWS: Readonly<Record<string, string>> = {
  DrawerLayoutAndroid: 'AndroidDrawerLayout',
};

export function lazyNativeViewName(
  name: string,
  body: NodePath,
): string | null {
  const binding = body.scope.getBinding(name);
  if (!binding?.path.isVariableDeclarator()) return null;
  const { id } = binding.path.node;
  if (!t.isIdentifier(id)) return null;
  const declared = t.isTSTypeAnnotation(id.typeAnnotation)
    ? id.typeAnnotation.typeAnnotation
    : null;
  const types = t.isTSUnionType(declared) ? declared.types : [declared];
  const query = types.find(t.isTSTypeQuery);
  if (!query || !t.isIdentifier(query.exprName)) return null;
  const local = query.exprName.name;
  const program = body.scope.getProgramParent().path.node;
  if (!t.isProgram(program)) return null;
  for (const statement of program.body) {
    if (
      !t.isImportDeclaration(statement) ||
      statement.source.value !== REACT_NATIVE_MODULE
    )
      continue;
    const specifier = statement.specifiers.find(
      each => each.local.name === local,
    );
    if (specifier) return NATIVE_VIEWS[importedNameOf(specifier)] ?? null;
  }
  return null;
}
