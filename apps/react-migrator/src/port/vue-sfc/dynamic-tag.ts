import type { NodePath, Scope } from '@babel/traverse';
import type { Expression, LVal, Statement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { isFunctionValue } from '../react-shapes.ts';
import { replaceReference } from './element-reads.ts';
import { constDeclaration } from './hook-rules.ts';
import type { IHookRules } from './hook-rules.ts';
import { PORT_RUNTIME } from './runtime-names.ts';

const NEXT = 'next';

export type IJsxTagRewriter = (
  references: NodePath[],
  name: string,
  read: () => Expression,
) => void;

// Every read of `name` becomes `read()`; a shorthand `{ x }` becomes `{ x: read() }`
export function replaceReads(
  scope: Scope,
  name: string,
  read: () => Expression,
  onJsxTag: IJsxTagRewriter = dynamicTag,
): void {
  const binding = scope.getBinding(name);
  if (binding === undefined) return;
  if (binding.constantViolations.length > 0) refuse(`${name} is reassigned`);
  const jsxRefs = binding.referencePaths.filter(each => each.isJSXIdentifier());
  for (const reference of binding.referencePaths) {
    if (!reference.isJSXIdentifier()) replaceReference(reference, read());
  }
  if (jsxRefs.length > 0) {
    onJsxTag(jsxRefs, name, read);
    scope.crawl();
  }
}

// Calls of `setX` become assignments, a setter passed on returns the declaration of a function.
// Only Vue and Svelte, whose state is one writable holder, hand a setter here
export function rewriteSetter(
  scope: Scope,
  state: string,
  setter: string,
  rules: IHookRules,
): Statement | null {
  const current = (): Expression => rules.reactivity.local(t.identifier(state));
  const assigned = (): LVal => {
    const holder = current();
    return t.isLVal(holder) ? holder : refuse(`${state} cannot be assigned`);
  };
  const references = scope.getBinding(setter)?.referencePaths ?? [];
  const calls = references.flatMap(reference => {
    const call = reference.parentPath;
    if (!call?.isCallExpression() || call.node.callee !== reference.node)
      return [];
    return call.node.arguments.length === 1 ? call : [];
  });
  if (calls.length < references.length) {
    const next = scope.generateUidIdentifier(NEXT);
    const write = t.expressionStatement(
      t.assignmentExpression('=', assigned(), next),
    );
    const helper = t.callExpression(t.identifier(PORT_RUNTIME.setter), [
      t.arrowFunctionExpression([], current()),
      t.arrowFunctionExpression([t.cloneNode(next)], t.blockStatement([write])),
    ]);
    rules.runtime.add(PORT_RUNTIME.setter);
    return constDeclaration(setter, helper);
  }
  const own = scope.getBinding(state);
  for (const call of calls) {
    // A callback parameter named like the state would take the write, so the parameter is renamed
    const inner = call.scope.getBinding(state);
    if (inner !== undefined && inner !== own) inner.scope.rename(state);
    const [next] = call.node.arguments;
    if (!t.isExpression(next)) return refuse(`${setter} spread argument`);
    // `setX(prev => next)` assigns the updater's result over the current value
    const value = isFunctionValue(next)
      ? t.callExpression(next, [current()])
      : next;
    call.replaceWith(t.assignmentExpression('=', assigned(), value));
  }
  return null;
}

function depthOf(path: NodePath): number {
  let depth = 0;
  for (
    let current = path.parentPath;
    current !== null;
    current = current.parentPath
  )
    depth += 1;
  return depth;
}

// A fragment keeps the root tag inside a child expression Solid tracks
export function dynamicTag(
  references: NodePath[],
  name: string,
  read: () => Expression,
): void {
  // Rewrite deepest tags first so wrapping an outer element never leaves an inner path stale
  const ordered = [...references].sort((a, b) => depthOf(b) - depthOf(a));
  for (const reference of ordered) {
    const opening = reference.parentPath;
    if (opening?.isJSXClosingElement()) continue;
    const element = opening?.parentPath;
    if (
      !opening?.isJSXOpeningElement() ||
      opening.node.name !== reference.node ||
      !element?.isJSXElement()
    )
      return refuse(`${name} is used as a JSX tag: no rule yet`);
    const local = element.scope.generateUidIdentifier(name);
    const { openingElement, closingElement } = element.node;
    openingElement.name = t.jsxIdentifier(local.name);
    if (closingElement) closingElement.name = t.jsxIdentifier(local.name);
    const render = t.arrowFunctionExpression(
      [],
      t.blockStatement([
        constDeclaration(local.name, read()),
        t.returnStatement(element.node),
      ]),
    );
    element.replaceWith(
      t.jsxFragment(t.jsxOpeningFragment(), t.jsxClosingFragment(), [
        t.jsxExpressionContainer(t.callExpression(render, [])),
      ]),
    );
  }
}
