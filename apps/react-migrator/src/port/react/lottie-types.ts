import type { NodePath } from '@babel/traverse';
import type { Program, VariableDeclarator } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { DEFAULT_PROPS } from '../class-members.ts';

const PARSE_SOURCES = 'parsePossibleSources';

function omitUndefinedSource(declarator: VariableDeclarator): void {
  const { id, init } = declarator;
  if (!t.isIdentifier(id) || !t.isTSTypeAnnotation(id.typeAnnotation)) return;
  if (!t.isObjectExpression(init)) return;
  const index = init.properties.findIndex(
    field =>
      t.isObjectProperty(field, { computed: false }) &&
      t.isIdentifier(field.key, { name: 'source' }) &&
      t.isIdentifier(field.value, { name: 'undefined' }),
  );
  if (index < 0) return;
  init.properties.splice(index, 1);
  const partialProps = t.tsTypeReference(
    t.identifier('Partial'),
    t.tsTypeParameterInstantiation([id.typeAnnotation.typeAnnotation]),
  );
  id.typeAnnotation = null;
  declarator.init = t.tsSatisfiesExpression(init, partialProps);
}

export function repairLottieTypes(program: NodePath<Program>): void {
  const view = program.scope.getBinding('LottieView')?.path;
  const parser = program.scope.getBinding(PARSE_SOURCES);
  if (!view?.isClassDeclaration() || !parser?.path.isImportSpecifier()) return;
  const imported = parser.path.parentPath;
  if (
    !imported.isImportDeclaration() ||
    imported.node.source.value !== './utils'
  )
    return;

  const defaults = program.scope.getBinding(DEFAULT_PROPS)?.path;
  if (defaults?.isVariableDeclarator()) omitUndefinedSource(defaults.node);

  view.traverse({
    MemberExpression(path) {
      const { object, property, computed } = path.node;
      if (computed || !t.isIdentifier(property, { name: 'sourceJson' })) return;
      if (!t.isIdentifier(object)) return;
      const declaration = path.scope.getBinding(object.name)?.path;
      if (!declaration?.isVariableDeclarator()) return;
      const { init } = declaration.node;
      if (
        !t.isCallExpression(init) ||
        !t.isIdentifier(init.callee, { name: PARSE_SOURCES })
      )
        return;
      if (declaration.scope.getBinding(PARSE_SOURCES) !== parser) return;
      path.replaceWith(
        t.optionalMemberExpression(object, property, computed, true),
      );
    },
  });
}
