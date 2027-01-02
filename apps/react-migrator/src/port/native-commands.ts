// RN's native commands go through React's renderer, so a port builds them with the engine's builder
import type { NodePath } from '@babel/traverse';
import type { Program, Statement } from '@babel/types';
import { ENGINE } from '../oracle/runtime-mock.ts';
import { babelTypes as t, importedNameOf } from '../source-graph.ts';
import { unwrapCasts } from './react-shapes.ts';
import { REACT_NATIVE_MODULE } from './vue-sfc/sfc-imports.ts';

const BUILDER = 'codegenNativeCommands';
const BUILDER_MODULE = `react-native/Libraries/Utilities/${BUILDER}`;
const EXPORTED = 'commands';

// The local name the module calls RN's builder by, once its import points at the engine
function retargetBuilder(statement: NodePath<Statement>): string | null {
  if (!statement.isImportDeclaration()) return null;
  const { source, specifiers } = statement.node;
  const isOwnModule = source.value === BUILDER_MODULE;
  const taken = specifiers.find(specifier => {
    if (isOwnModule) return t.isImportDefaultSpecifier(specifier);
    return (
      source.value === REACT_NATIVE_MODULE &&
      importedNameOf(specifier) === BUILDER
    );
  });
  if (taken === undefined) return null;
  const local = t.identifier(taken.local.name);
  const added = t.importDeclaration(
    [t.importSpecifier(local, t.identifier(BUILDER))],
    t.stringLiteral(ENGINE),
  );
  statement.insertAfter(added);
  statement.node.specifiers = specifiers.filter(
    specifier => specifier !== taken,
  );
  if (statement.node.specifiers.length === 0) statement.remove();
  return local.name;
}

// RN's codegen rewrites `export const Commands = builder(...)`, and leaves an export list alone
function exportByList(statement: NodePath<Statement>, builder: string): void {
  if (!statement.isExportNamedDeclaration()) return;
  const { declaration } = statement.node;
  if (!t.isVariableDeclaration(declaration)) return;
  const [declarator] = declaration.declarations;
  if (declarator === undefined || !t.isIdentifier(declarator.id)) return;
  const call = declarator.init ? unwrapCasts(declarator.init) : null;
  if (
    !t.isCallExpression(call) ||
    !t.isIdentifier(call.callee, { name: builder })
  )
    return;
  const annotation = declarator.id.typeAnnotation;
  const types = call.typeParameters;
  if (
    t.isTSTypeAnnotation(annotation) &&
    t.isTSTypeParameterInstantiation(types) &&
    t.isNodesEquivalent(annotation.typeAnnotation, types.params[0])
  ) {
    declarator.id.typeAnnotation = null;
  }
  const { scope } = statement;
  const local = scope.hasBinding(EXPORTED)
    ? scope.generateUid(EXPORTED)
    : EXPORTED;
  const exported = t.identifier(declarator.id.name);
  declarator.id.name = local;
  const list = t.exportNamedDeclaration(null, [
    t.exportSpecifier(t.identifier(local), exported),
  ]);
  statement.replaceWithMultiple([declaration, list]);
}

export function useEngineCommands(program: NodePath<Program>): void {
  const builders = program
    .get('body')
    .flatMap(statement => retargetBuilder(statement) ?? []);
  for (const builder of builders) {
    for (const statement of program.get('body'))
      exportByList(statement, builder);
  }
}
