// A memo recomputes when its deps change, so a dep the body never names is read ahead of the body
import type { CallExpression, Expression, Node } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { isFunctionValue } from '../react-shapes.ts';

// `a`, `a.b` and `a?.b()` all hang on `a`, the name a read of them goes through
function rootName(node: Node): string | null {
  if (t.isIdentifier(node)) return node.name;
  if (t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) {
    return rootName(node.object);
  }
  return null;
}

export function namesIn(node: Node): Set<string> {
  const names = new Set<string>();
  t.traverseFast(node, inner => {
    if (t.isIdentifier(inner)) names.add(inner.name);
  });
  return names;
}

export function readMemoDependencies(call: CallExpression): void {
  const [getter, deps] = call.arguments;
  if (!isFunctionValue(getter) || !t.isArrayExpression(deps)) return;
  const isPlain =
    getter.params.length === 0 && !getter.async && !getter.generator;
  if (!isPlain) return;
  const named = namesIn(getter);
  const unread = deps.elements.filter(dep => {
    const root = dep === null ? null : rootName(dep);
    return root !== null && !named.has(root);
  });
  if (unread.length === 0) return;
  const reads = unread.flatMap(dep =>
    t.isExpression(dep) ? [t.expressionStatement(dep)] : [],
  );
  const body = t.isBlockStatement(getter.body)
    ? getter.body.body
    : [t.returnStatement(getter.body satisfies Expression)];
  const widened = t.arrowFunctionExpression(
    [],
    t.blockStatement([...reads, ...body]),
  );
  widened.returnType = getter.returnType;
  call.arguments[0] = widened;
}
