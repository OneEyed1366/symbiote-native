import type { NodePath } from '@babel/traverse';
import type { Program } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

const REACT = 'react';

export function retainReactComponentTypes(program: NodePath<Program>): void {
  program.traverse({
    TSTypeReference(path) {
      const name = path.node.typeName;
      if (!t.isIdentifier(name)) return;
      const binding = path.scope.getBinding(name.name);
      if (!binding?.path.isImportSpecifier()) return;
      const declaration = binding.path.parentPath;
      if (
        !declaration.isImportDeclaration() ||
        declaration.node.source.value !== REACT
      )
        return;
      if (!t.isIdentifier(binding.path.node.imported, { name: 'Component' }))
        return;
      path.replaceWith(
        t.tsImportType(
          t.stringLiteral(REACT),
          t.identifier('Component'),
          path.node.typeParameters,
        ),
      );
    },
  });
}
