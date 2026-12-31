import type { NodePath } from '@babel/traverse';
import type { Program, TSEntityName } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

function instanceType(name: TSEntityName) {
  return t.tsTypeReference(
    t.identifier('InstanceType'),
    t.tsTypeParameterInstantiation([t.tsTypeQuery(t.cloneNode(name, true))]),
  );
}

export function alignAngularPrototypeProps(program: NodePath<Program>): void {
  program.traverse({
    TSIndexedAccessType(path) {
      const wrapped = path.node.objectType;
      const object = t.isTSParenthesizedType(wrapped)
        ? wrapped.typeAnnotation
        : wrapped;
      if (!t.isTSTypeQuery(object) || !t.isTSQualifiedName(object.exprName))
        return;
      const props = object.exprName;
      if (!t.isIdentifier(props.right, { name: 'props' })) return;
      if (
        !t.isTSQualifiedName(props.left) ||
        !t.isIdentifier(props.left.right, { name: 'prototype' })
      )
        return;
      const name = props.left.left;
      const propType = t.tsTypeLiteral([
        t.tsPropertySignature(
          t.identifier('props'),
          t.tsTypeAnnotation(t.tsInferType(t.tsTypeParameter(null, null, 'P'))),
        ),
      ]);
      path.node.objectType = t.tsParenthesizedType(
        t.tsConditionalType(
          instanceType(name),
          propType,
          t.tsTypeReference(t.identifier('P')),
          instanceType(name),
        ),
      );
    },
  });
}
