// A Solid component reads its children as data through a context its reader opens, so a child
// with no view answers with its props, where React hands the reader an element
import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  Function as IFunction,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { rewriteToArrayCalls } from '../children-calls.ts';
import { PORT_RUNTIME } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';

// `Children.toArray<ReactElement<P>>(content)` reads the content where the reader opens it
export function lowerChildrenReads(
  fn: NodePath<IFunction>,
  rules: IHookRules,
): void {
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
