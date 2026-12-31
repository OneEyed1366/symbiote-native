import type { NodePath } from '@babel/traverse';
import type { Program } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

// Vue exposes `capture` on a proxy, but `findNodeHandle` needs its `$el`
export function resolveViewShotHost(program: NodePath<Program>) {
  const { bindings } = program.scope;
  const capture = bindings.captureRef?.path;
  if (!capture?.isFunctionDeclaration() || !bindings.ViewShotComponent) return;
  const source = bindings.RNViewShot?.path.parent;
  if (!t.isImportDeclaration(source) || source.source.value !== './RNViewShot')
    return;
  capture.traverse({
    CallExpression(path) {
      if (path.getFunctionParent() !== capture) return;
      const { callee, arguments: args } = path.node;
      if (!t.isIdentifier(callee, { name: 'findNodeHandle' })) return;
      const [arg] = args;
      if (!t.isTSAsExpression(arg)) return;
      const host = arg.expression;
      if (!t.isIdentifier(host, { name: 'viewHandle' })) return;
      args[0] = t.conditionalExpression(
        t.logicalExpression(
          '&&',
          host,
          t.binaryExpression('in', t.stringLiteral('$el'), t.cloneNode(host)),
        ),
        t.memberExpression(t.cloneNode(host), t.identifier('$el')),
        t.cloneNode(host),
      );
    },
  });
}
