// Calling a method's own name on `super` proves it overrides one, which a strict config wants said
import type { NodePath } from '@babel/traverse';
import type { ClassMethod, File } from '@babel/types';
import { babelTypes as t, traverse } from '../source-graph.ts';

function callsOwnNameOnSuper(
  method: NodePath<ClassMethod>,
  name: string,
): boolean {
  let isFound = false;
  method.traverse({
    MemberExpression: path => {
      const { object, property, computed } = path.node;
      if (t.isSuper(object) && !computed && t.isIdentifier(property, { name }))
        isFound = true;
    },
  });
  return isFound;
}

export function markOverrides(file: File): void {
  traverse(file, {
    ClassMethod: method => {
      const { key, computed, kind, override } = method.node;
      const isCandidate = !override && !computed && kind !== 'constructor';
      if (!isCandidate || !t.isIdentifier(key)) return;
      if (callsOwnNameOnSuper(method, key.name)) method.node.override = true;
    },
  });
}
