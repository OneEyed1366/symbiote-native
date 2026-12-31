import type { NodePath } from '@babel/traverse';
import type { Statement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

export function widenVueChildArrayQueries(
  statement: NodePath<Statement>,
): void {
  statement.traverse({
    Function(path) {
      for (const param of path.get('params')) {
        if (!param.isIdentifier()) continue;
        const annotation = param.node.typeAnnotation;
        if (!t.isTSTypeAnnotation(annotation)) continue;
        const type = annotation.typeAnnotation;
        if (
          !t.isTSTypeReference(type) ||
          !t.isIdentifier(type.typeName, { name: 'VNodeChild' })
        )
          continue;
        const binding = path.scope.getBinding(param.node.name);
        path.traverse({
          TSTypeQuery(query) {
            const name = query.node.exprName;
            if (!t.isIdentifier(name, { name: param.node.name })) return;
            if (query.scope.getBinding(name.name) !== binding) return;
            const parent = query.parentPath;
            const array = parent.isTSParenthesizedType()
              ? parent.parentPath
              : parent;
            if (array?.isTSArrayType())
              query.replaceWith(t.cloneNode(type, true));
          },
        });
      }
    },
  });
}
