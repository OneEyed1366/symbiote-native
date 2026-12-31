import type { Scope } from '@babel/traverse';
import { babelTypes as t } from '../source-graph.ts';

// Tags bound to `createAnimatedComponent(...)` or `getNativeComponent()` draw one native view
// even though their JSX name is upper-case
export function isHostWrapperTag(scope: Scope, tag: string): boolean {
  const declaration = scope.getBinding(tag)?.path.node;
  if (
    !t.isVariableDeclarator(declaration) ||
    !t.isCallExpression(declaration.init)
  ) {
    return false;
  }
  const { callee } = declaration.init;
  if (
    t.isMemberExpression(callee, { computed: false }) &&
    t.isIdentifier(callee.property, { name: 'createAnimatedComponent' })
  ) {
    return true;
  }
  if (t.isIdentifier(callee, { name: 'getNativeComponent' })) return true;
  return (
    t.isMemberExpression(callee, { computed: false }) &&
    t.isIdentifier(callee.object, { name: 'getNativeComponent' }) &&
    t.isIdentifier(callee.property, { name: 'current' })
  );
}

export function isWrapperTag(
  scope: Scope,
  tag: { kind: string; name?: string; hasHandle?: boolean },
): boolean {
  return (
    tag.kind === 'component' &&
    tag.name !== undefined &&
    !tag.hasHandle &&
    isHostWrapperTag(scope, tag.name)
  );
}
