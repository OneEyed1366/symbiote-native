// A Solid component reads its children as data through a context its reader opens, so a child
// with no view answers with its props, where React hands the reader an element
import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  Function as IFunction,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import {
  childCallbackReferences,
  childrenMethod,
  rewriteToArrayCalls,
} from '../children-calls.ts';
import { PORT_RUNTIME } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { deferred } from './child-data.ts';

function isDrawnLocal(reference: NodePath): boolean {
  if (!reference.isIdentifier()) return false;
  const binding = reference.scope.getBinding(reference.node.name);
  if (!binding?.path.isVariableDeclarator()) return false;
  const { id } = binding.path.node;
  if (!t.isIdentifier(id) || !t.isTSTypeAnnotation(id.typeAnnotation))
    return false;
  const annotation = id.typeAnnotation.typeAnnotation;
  return (
    t.isTSTypeReference(annotation) &&
    t.isTSQualifiedName(annotation.typeName) &&
    t.isIdentifier(annotation.typeName.left, { name: 'JSX' }) &&
    t.isIdentifier(annotation.typeName.right, { name: 'Element' })
  );
}

// `Children.toArray<ReactElement<P>>(content)` reads the content where the reader opens it
export function lowerChildrenReads(
  fn: NodePath<IFunction>,
  rules: IHookRules,
): void {
  fn.traverse({
    CallExpression(call) {
      const { callee } = call.node;
      const runtimeCall =
        rules.runtime.has(PORT_RUNTIME.children) &&
        t.isMemberExpression(callee, { computed: false }) &&
        t.isIdentifier(callee.object, { name: PORT_RUNTIME.children }) &&
        t.isIdentifier(callee.property, { name: 'forEach' });
      if (!runtimeCall && childrenMethod(call, rules.react) !== 'forEach')
        return;
      for (const reference of childCallbackReferences(call, 'forEach', 1)) {
        const assignment = reference.parentPath;
        if (!assignment?.isAssignmentExpression({ operator: '=' })) continue;
        if (
          assignment.node.right !== reference.node ||
          !reference.isExpression()
        )
          continue;
        if (!isDrawnLocal(assignment.get('left'))) continue;
        reference.replaceWith(deferred(reference.node, rules));
      }
    },
  });
  rewriteToArrayCalls(fn, rules.react, content => {
    rules.runtime.add(PORT_RUNTIME.childElements);
    return t.callExpression(t.identifier(PORT_RUNTIME.childElements), [
      t.arrowFunctionExpression([], content),
    ]);
  });
}

// A component that returns `null` is a child a reader may ask for its props
export function answerReaders(
  component: ArrowFunctionExpression,
  rules: IHookRules,
): void {
  const { body } = component;
  const last = t.isBlockStatement(body) ? body.body.at(-1) : undefined;
  const isReturned =
    t.isReturnStatement(last) && t.isNullLiteral(last.argument);
  if (!isReturned && !t.isNullLiteral(body)) return;
  const [first] = component.params;
  const given = t.isIdentifier(first)
    ? t.identifier(first.name)
    : t.objectExpression([]);
  const answer = t.callExpression(t.identifier(PORT_RUNTIME.asChild), [given]);
  if (t.isReturnStatement(last) && isReturned) last.argument = answer;
  else component.body = answer;
  rules.runtime.add(PORT_RUNTIME.asChild);
}
