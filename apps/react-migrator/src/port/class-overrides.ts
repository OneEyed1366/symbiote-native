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

function hasUntypedSuperClass(method: NodePath<ClassMethod>): boolean {
  const klass = method.parentPath?.parentPath;
  if (!klass?.isClass()) return false;
  const { superClass } = klass.node;
  if (!t.isIdentifier(superClass)) return false;
  const binding = klass.scope.getBinding(superClass.name);
  if (!binding?.path.isVariableDeclarator()) return false;
  const { id, init } = binding.path.node;
  if (t.isIdentifier(id) && t.isTSTypeAnnotation(id.typeAnnotation))
    return false;
  if (!t.isCallExpression(init)) return false;
  const { callee } = init;
  return (
    t.isMemberExpression(callee, { computed: false }) &&
    t.isIdentifier(callee.object, { name: 'Object' }) &&
    t.isIdentifier(callee.property, { name: 'getPrototypeOf' })
  );
}

export function markOverrides(file: File): void {
  traverse(file, {
    ClassMethod: method => {
      const { key, computed, kind, override } = method.node;
      const isCandidate = !override && !computed && kind !== 'constructor';
      if (!isCandidate || !t.isIdentifier(key)) return;
      if (hasUntypedSuperClass(method)) return;
      if (callsOwnNameOnSuper(method, key.name)) method.node.override = true;
    },
  });
}
